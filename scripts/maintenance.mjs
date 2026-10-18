import { writeFileSync } from 'node:fs';
import { resolve, relative, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, readJson } from './artifact.mjs';
import { capture, verifyRecovery, exactReceipts, registerExact, restore, verifySnapshotPublic } from './recovery.mjs';
import { maintenanceAwsAdapter, validateConfig, preparePurge, finishPublication, verifyReleaseTag } from './delivery.mjs';
import { cutoverGate } from './cutover.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
export function outsideCheckout(path, checkout = repo) {
  const absolute = resolve(path), child = relative(resolve(checkout), absolute);
  if (!child || (!child.startsWith('..' + '/') && child !== '..' && !isAbsolute(child))) throw new Error('Keep the backup outside the website checkout');
  return absolute;
}
export function prepareMaintenanceConfig({ config, recovery, reviewer, backupSaved, downtimeAccepted, writersStopped, now = new Date().toISOString() }) {
  validateConfig(config);
  if (config.environment !== 'website-production' || recovery.manifest.provenance !== 'operator-storage-capture'
      || backupSaved !== true || downtimeAccepted !== true || writersStopped !== true
      || typeof reviewer !== 'string' || !reviewer.trim() || !Number.isFinite(Date.parse(now))) throw new Error('Verified operator backup, reviewer, stopped writers and accepted downtime required');
  const plan = readJson(join(recovery.root, 'plan.json'));
  const proposed = { ...config, productionEnabled: true, activeWriter: config.repository,
    exactReleases: Object.fromEntries(exactReceipts(recovery).map((item) => [item.path.slice('deployments/exact/v'.length, -5),
      { sourceCommit: item.sourceCommit, receiptPath: item.path, receiptSha256: item.sha256 }])),
    recoveryApprovals: { ...config.recoveryApprovals, [recovery.digest]: 'operator-storage-capture' },
    cutover: { schemaVersion: 'pulse.website-cutover.v2', mode: 'maintenance-window', status: 'approved',
      snapshotSha256: recovery.digest, sourceCommit: plan.sourceCommit, reviewedBy: reviewer.trim(), reviewedAt: now,
      backupSaved: true, downtimeAccepted: true,
      writer: { previous: 'pulse-compute/pulse', next: config.repository, oldDisabled: true, oldRunsDrained: true } } };
  const source = config.productionSource;
  if (!source || source.tag !== `v${source.releaseVersion}` || !/^[a-f0-9]{40}$/.test(source.commit || '')
      || proposed.exactReleases[source.releaseVersion]?.sourceCommit !== source.commit) {
    throw new Error('Saved snapshot does not preserve the reviewed production source; reconcile the existing backup and release receipts before activation');
  }
  cutoverGate(proposed);
  return proposed;
}
export async function rollbackMaintenance({ recovery, config, mode = 'automatic', env = process.env,
  adapterFactory = () => maintenanceAwsAdapter('rollback', config, env),
  publicCheck = () => verifySnapshotPublic(recovery, config), fetcher = fetch, retryOptions }) {
  const purge = preparePurge(config, mode, env, fetcher);
  const report = await restore({ root: recovery.root, approvedDigest: recovery.digest, config,
    adapter: adapterFactory(), mutableOnly: true, productionRollback: true, retryOptions });
  return finishPublication(report, { mode, purge, publicCheck, retryOptions });
}
export async function main(args = process.argv.slice(2), env = process.env) {
  const [action, ...rest] = args, options = {};
  const allowed = {
    capture: ['--output', '--confirm-writers-stopped'],
    verify: ['--snapshot', '--digest'],
    prepare: ['--snapshot', '--digest', '--reviewer', '--backup-saved', '--accept-downtime', '--confirm-writers-stopped', '--output'],
    register: ['--snapshot', '--confirm-writers-stopped'],
    rollback: ['--snapshot', '--confirm-writers-stopped', '--purge-mode'],
    'verify-rollback': ['--snapshot'],
    public: ['--snapshot'],
  };
  if (!allowed[action]) throw new Error('Use capture, verify, prepare, register, rollback, verify-rollback or public');
  for (let i = 0; i < rest.length; i += 2) {
    if (!allowed[action].includes(rest[i]) || !rest[i + 1] || options[rest[i]]) throw new Error('Invalid maintenance arguments');
    options[rest[i]] = rest[i + 1];
  }
  const need = (name) => { if (!options[name]) throw new Error(`Required: ${name}`); return options[name]; };
  const yes = (name) => { if (need(name) !== 'true') throw new Error(`${name} must be true`); return true; };
  if (['capture', 'prepare', 'register', 'rollback'].includes(action)) yes('--confirm-writers-stopped');
  const config = readJson(join(repo, 'deployment.json'));
  if (action === 'capture') {
    const output = outsideCheckout(need('--output')), adapter = maintenanceAwsAdapter('capture', config, env), plan = readJson(join(repo, 'recovery-plan.json'));
    for (const source of [{ tag: `v${plan.releaseVersion}`, commit: plan.sourceCommit }, ...plan.archives.map((item) => ({ tag: item.segment, commit: item.sourceCommit }))]) await verifyReleaseTag({ manifest: { source } });
    const recovery = await capture({ adapter, output, plan, provenance: 'operator-storage-capture' });
    return { snapshot: output, sha256: recovery.digest, objects: recovery.manifest.objects.length };
  }
  const root = outsideCheckout(need('--snapshot'));
  const digest = ['verify', 'prepare'].includes(action) ? need('--digest') : cutoverGate(config).snapshotSha256;
  const recovery = verifyRecovery(root, digest);
  if (action === 'verify') return { snapshot: root, sha256: recovery.digest, objects: recovery.manifest.objects.length, verified: true };
  if (action === 'prepare') {
    const proposed = prepareMaintenanceConfig({ config, recovery, reviewer: need('--reviewer'), backupSaved: yes('--backup-saved'), downtimeAccepted: yes('--accept-downtime'), writersStopped: true });
    const output = resolve(need('--output'));
    // Write a proposal; never edit/activate deployment.json as a side effect.
    if (output === join(repo, 'deployment.json')) throw new Error('Write a proposal outside deployment.json, then review its diff');
    writeFileSync(output, json(proposed), { flag: 'wx' });
    return { proposal: output, sha256: recovery.digest, next: 'Review and merge this configuration before registration and delivery' };
  }
  if (action === 'verify-rollback') return { recoverySha256: recovery.digest, storage: { status: 'not-checked' },
    freshness: { status: 'verified' }, publicReport: await verifySnapshotPublic(recovery, config) };
  if (action === 'public') return verifySnapshotPublic(recovery, config, undefined, undefined, true);
  if (recovery.manifest.provenance !== 'operator-storage-capture' || config.cutover.schemaVersion !== 'pulse.website-cutover.v2') throw new Error('Maintenance operation needs the reviewed operator snapshot');
  const receipts = exactReceipts(recovery);
  if (receipts.length !== Object.keys(config.exactReleases).length || receipts.some((item) => {
    const approved = config.exactReleases[item.path.slice('deployments/exact/v'.length, -5)];
    return !approved || approved.sourceCommit !== item.sourceCommit || approved.receiptPath !== item.path || approved.receiptSha256 !== item.sha256;
  })) throw new Error('Snapshot receipts differ from reviewed configuration');
  // Rollback needs no npm/tag/CI service: the original bytes are authenticated
  // by the committed snapshot digest, including their original response metadata.
  if (action === 'register') {
    return registerExact({ root, approvedDigest: digest, config, adapter: maintenanceAwsAdapter(action, config, env) });
  }
  return rollbackMaintenance({ recovery, config, mode: options['--purge-mode'], env });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(JSON.stringify(await main(), null, 2)); }
  catch (error) { if (error.deliveryReport) console.log(JSON.stringify(error.deliveryReport, null, 2)); console.error(error.message); process.exitCode = 1; }
}
