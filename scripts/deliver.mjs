import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { verifyArtifact, json } from './artifact.mjs';
import { validateConfig, awsAdapter, filesystemAdapter, preparePurge, purgeMode, finishPublication, productionSourceGate, verifyPublic, responsePolicyGate, deliver, verifyReleaseTag, exactProof, verifyNpm } from './delivery.mjs';
import { verifyRecovery, retainedApproval, restore } from './recovery.mjs';
import { verifyBinding } from './github-artifact.mjs';
import { verifyPreviousWriterIdle } from './owner-handoff.mjs';
import { writeDeliveryPolicy } from './delivery-policy-output.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2), options = {};
for (let i = 0; i < args.length; i += 2) {
  if (!['--artifact', '--phase', '--driver', '--storage', '--binding', '--report', '--config', '--retained-digest', '--legacy-snapshot', '--snapshot-digest', '--purge-mode', '--verify-only'].includes(args[i]) || !args[i + 1] || options[args[i]]) throw new Error('Invalid delivery arguments');
  options[args[i]] = args[i + 1];
}
const artifact = resolve(options['--artifact'] || '.pulse-site-artifact'), phase = options['--phase'], config = validateConfig(JSON.parse(readFileSync(resolve(options['--config'] || resolve(root, 'deployment.json')))));
const mode = purgeMode(options['--purge-mode']);
if (![undefined, 'true', 'false'].includes(options['--verify-only'])) throw new Error('verify-only must be true or false');
const verifyOnly = options['--verify-only'] === 'true';
if (verifyOnly && options['--legacy-snapshot']) throw new Error('Use maintenance verify-rollback for the saved initial snapshot');
const candidate = verifyArtifact(artifact); let adapter, purge, publicCheck, binding = null;
if (!options['--legacy-snapshot']) productionSourceGate(candidate, config);
if (options['--driver'] === 'aws') {
  if (options['--retained-digest']) {
    const recovery = verifyRecovery(resolve(artifact, '..'), options['--retained-digest']);
    retainedApproval(recovery, config);
    if (recovery.candidate.digest !== candidate.digest) throw new Error('Retained artifact differs');
  } else {
    if (!options['--binding']) throw new Error('Authenticated artifact binding required');
    binding = JSON.parse(readFileSync(resolve(options['--binding'])));
    await verifyBinding(binding, candidate, process.env.GITHUB_TOKEN);
  }
  if (config.environment === 'website-production' && options['--config']) throw new Error('Production reads committed deployment.json only');
  if (!candidate.manifest.production) throw new Error('Preview artifact cannot deploy to production');
  if (config.cutover?.schemaVersion === 'pulse.website-cutover.v3') await verifyPreviousWriterIdle(config);
  // Automatic mode still validates purge authority before storage mutations.
  // Verification-only never purges or writes storage.
  purge = verifyOnly ? null : preparePurge(config, mode); adapter = awsAdapter(config);
  publicCheck = async (checked, exact) => {
    await responsePolicyGate(checked, config, fetch, phase);
    return verifyPublic(checked, config, phase, fetch, undefined, exact);
  };
} else if (options['--driver'] === 'filesystem' && options['--storage']) {
  adapter = filesystemAdapter(resolve(options['--storage']));
} else throw new Error('Explicit aws or filesystem --storage driver required');
// The workflow's existing delivery-artifact upload retains these exact bytes,
// including for verify-only or a later storage/public-check failure. Legacy
// rollback restores different bytes, so its reference candidate is not exported.
if (options['--report'] && !options['--legacy-snapshot']) writeDeliveryPolicy(candidate, {
  phase, verifyOnly, binding, reportPath: resolve(options['--report']), summaryPath: process.env.GITHUB_STEP_SUMMARY,
});
let report;
try {
  if (options['--legacy-snapshot']) {
    if (options['--driver'] !== 'aws' || config.environment !== 'website-production') throw new Error('Initial rollback uses protected production workflow');
    const recovery = verifyRecovery(resolve(options['--legacy-snapshot']), options['--snapshot-digest']);
    if (recovery.manifest.kind !== 'published-prefix' || candidate.manifest.source.commit !== JSON.parse(readFileSync(resolve(recovery.root, 'plan.json'))).sourceCommit) throw new Error('Rollback release source differs');
    await verifyReleaseTag(candidate); await exactProof(candidate, config, adapter);
    const npmReport = await verifyNpm(candidate);
    report = await restore({ root: recovery.root, approvedDigest: recovery.digest, config, adapter, mutableOnly: true, productionRollback: true });
    report.npmReport = npmReport;
    report = await finishPublication(report, { mode, purge });
  } else {
    if (options['--snapshot-digest']) throw new Error('Snapshot digest needs legacy snapshot');
    report = await deliver({ artifact, config, adapter, phase, purge, publicCheck, mode, verifyOnly });
  }
} catch (error) {
  if (options['--report'] && error.deliveryReport) writeFileSync(resolve(options['--report']), json(error.deliveryReport));
  throw error;
}
if (options['--report']) writeFileSync(resolve(options['--report']), json(report));
console.log(JSON.stringify(report));
if (report.freshness?.status === 'pending-owner-flush') console.warn('Storage verified; public cache freshness is pending owner flush and verification.');
