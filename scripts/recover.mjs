import { writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { capture, retain, backup, fetchRecovery, restore, registerExact, verifyRecovery, verifySnapshotPublic } from './recovery.mjs';
import { filesystemAdapter, captureAwsAdapter, preservationAwsAdapter, backupAwsAdapter, awsAdapter, cdn, verifyReleaseTag } from './delivery.mjs';
import { files, json, readJson } from './artifact.mjs';
const action = process.argv[2], args = process.argv.slice(3), options = {};
for (let i = 0; i < args.length; i += 2) {
  if (!['--config', '--artifact', '--binding', '--snapshot', '--digest', '--driver', '--storage', '--backup-storage', '--output', '--report', '--mutable-only', '--write-config', '--exact-only'].includes(args[i]) || !args[i + 1] || options[args[i]]) throw new Error('Invalid recovery arguments');
  options[args[i]] = args[i + 1];
}
if (!['capture', 'retain', 'fetch', 'restore', 'register', 'verify', 'public'].includes(action)) throw new Error('Use capture, retain, fetch, restore, register, verify or public');
const config = readJson(resolve(options['--config'] || 'deployment.json')), output = options['--output'] && resolve(options['--output']);
const aws = options['--driver'] === 'aws', local = options['--driver'] === 'filesystem';
if (!aws && !local && !['verify', 'public'].includes(action)) throw new Error('Explicit storage driver required');
const store = () => { if (!options['--storage']) throw new Error('Filesystem storage required'); return filesystemAdapter(resolve(options['--storage'])); };
const backupStore = () => aws ? backupAwsAdapter(process.env, undefined, config) : filesystemAdapter(resolve(options['--backup-storage'] || (() => { throw new Error('Separate backup storage required'); })()));
let report;
if (action === 'capture') {
  if (!output) throw new Error('Fresh capture output required');
  const plan = readJson('recovery-plan.json'), adapter = aws ? captureAwsAdapter() : { ...store(), list: async () => files(join(resolve(options['--storage']), 'objects/pulse')) };
  if (aws) for (const source of [{ tag: `v${plan.releaseVersion}`, commit: plan.sourceCommit }, ...plan.archives.map((item) => ({ tag: item.segment, commit: item.sourceCommit }))]) await verifyReleaseTag({ manifest: { source } });
  const recovery = await capture({ adapter, output, plan, provenance: aws ? 'protected-storage-capture' : 'filesystem-simulation' });
  report = await backup({ root: output, approvedDigest: recovery.digest, adapter: backupStore() });
} else if (action === 'retain') {
  if (!aws || !output || !options['--binding'] || !options['--artifact']) throw new Error('Retain requires protected AWS backup and checked artifact/binding');
  const recovery = await retain({ artifact: resolve(options['--artifact']), binding: readJson(options['--binding']), output, token: process.env.GITHUB_TOKEN });
  report = await backup({ root: output, approvedDigest: recovery.digest, adapter: backupStore() });
} else if (action === 'fetch') {
  if (!output) throw new Error('Fresh fetch output required');
  const recovery = await fetchRecovery({ output, approvedDigest: options['--digest'], adapter: backupStore() });
  report = { recoverySha256: recovery.digest, kind: recovery.manifest.kind };
} else {
  if (!options['--snapshot']) throw new Error('Snapshot required');
  const root = resolve(options['--snapshot']), approvedDigest = options['--digest'];
  if (action === 'verify') report = { recoverySha256: verifyRecovery(root, approvedDigest).digest };
  if (action === 'register') {
    if (options['--config']) throw new Error('Registration reads committed deployment.json only');
    report = await registerExact({ root, approvedDigest, config, adapter: aws ? preservationAwsAdapter() : store() });
  }
  if (action === 'restore') {
    if (!['true', undefined].includes(options['--mutable-only'])) throw new Error('mutable-only accepts true');
    // Purge authority is checked before any staging write.
    const snapshot = verifyRecovery(root, approvedDigest);
    if (aws && snapshot.manifest.provenance !== 'protected-storage-capture') throw new Error('Provider restore rejects simulated recovery');
    const purge = aws ? cdn(config) : null;
    report = await restore({ root, approvedDigest, config, adapter: aws ? awsAdapter(config) : store(), mutableOnly: options['--mutable-only'] === 'true' });
    if (purge) { await purge(); report.publicReport = await verifySnapshotPublic(verifyRecovery(root, approvedDigest), config); }
    if (options['--write-config', '--exact-only']) writeFileSync(resolve(options['--write-config', '--exact-only']), json({ ...config, exactReleases: report.exactReleases }));
  }
  if (action === 'public') report = await verifySnapshotPublic(verifyRecovery(root, approvedDigest), config, undefined, undefined, options['--exact-only'] === 'true');
}
if (options['--report']) writeFileSync(resolve(options['--report']), json(report));
console.log(JSON.stringify(report));
