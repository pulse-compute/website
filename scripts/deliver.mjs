import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { verifyArtifact, json } from './artifact.mjs';
import { validateConfig, awsAdapter, filesystemAdapter, cdn, verifyPublic, responsePolicyGate, deliver, verifyReleaseTag, exactProof, verifyNpm } from './delivery.mjs';
import { verifyRecovery, retainedApproval, restore, verifySnapshotPublic } from './recovery.mjs';
import { verifyBinding } from './github-artifact.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2), options = {};
for (let i = 0; i < args.length; i += 2) {
  if (!['--artifact', '--phase', '--driver', '--storage', '--binding', '--report', '--config', '--retained-digest', '--legacy-snapshot', '--snapshot-digest'].includes(args[i]) || !args[i + 1] || options[args[i]]) throw new Error('Invalid delivery arguments');
  options[args[i]] = args[i + 1];
}
const artifact = resolve(options['--artifact'] || '.pulse-site-artifact'), phase = options['--phase'], config = validateConfig(JSON.parse(readFileSync(resolve(options['--config'] || resolve(root, 'deployment.json')))));
const candidate = verifyArtifact(artifact); let adapter, purge, publicCheck;
if (options['--driver'] === 'aws') {
  if (options['--retained-digest']) {
    const recovery = verifyRecovery(resolve(artifact, '..'), options['--retained-digest']);
    retainedApproval(recovery, config);
    if (recovery.candidate.digest !== candidate.digest) throw new Error('Retained artifact differs');
  } else {
    if (!options['--binding']) throw new Error('Authenticated artifact binding required');
    const binding = JSON.parse(readFileSync(resolve(options['--binding'])));
    await verifyBinding(binding, candidate, process.env.GITHUB_TOKEN);
  }
  if (config.environment === 'website-production' && options['--config']) throw new Error('Production reads committed deployment.json only');
  if (!candidate.manifest.production) throw new Error('Preview artifact cannot deploy to production');
  // Validate purge credentials before adapter construction or storage mutations.
  purge = cdn(config); adapter = awsAdapter(config);
  await responsePolicyGate(candidate, config);
  publicCheck = async (checked, exact) => {
    await responsePolicyGate(checked, config);
    return verifyPublic(checked, config, phase, fetch, undefined, exact);
  };
} else if (options['--driver'] === 'filesystem' && options['--storage']) {
  adapter = filesystemAdapter(resolve(options['--storage']));
} else throw new Error('Explicit aws or filesystem --storage driver required');
let report;
if (options['--legacy-snapshot']) {
  if (options['--driver'] !== 'aws' || config.environment !== 'website-production') throw new Error('Initial rollback uses protected production workflow');
  const recovery = verifyRecovery(resolve(options['--legacy-snapshot']), options['--snapshot-digest']);
  if (recovery.manifest.kind !== 'published-prefix' || candidate.manifest.source.commit !== JSON.parse(readFileSync(resolve(recovery.root, 'plan.json'))).sourceCommit) throw new Error('Rollback release source differs');
  await verifyReleaseTag(candidate); await exactProof(candidate, config, adapter);
  const npmReport = await verifyNpm(candidate);
  report = await restore({ root: recovery.root, approvedDigest: recovery.digest, config, adapter, mutableOnly: true, productionRollback: true });
  await purge(); report.npmReport = npmReport; report.publicReport = await verifySnapshotPublic(recovery, config);
} else {
  if (options['--snapshot-digest']) throw new Error('Snapshot digest needs legacy snapshot');
  report = await deliver({ artifact, config, adapter, phase, purge, publicCheck });
}
if (options['--report']) writeFileSync(resolve(options['--report']), json(report));
console.log(JSON.stringify({ phase: report.productionRollback ? 'legacy-both' : phase, artifactSha256: report.artifactSha256, objectCount: report.objectCount, driver: options['--driver'] }));
