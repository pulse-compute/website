import { ownerHandoff } from './owner-handoff.mjs';
// These records are human-reviewed configuration, never populated by CI.
const sha = (value) => /^[a-f0-9]{64}$/.test(value || '');
const evidence = (value) => value && sha(value.sha256) && /^https:\/\/github\.com\/pulse-compute\/(website|pulse)\/actions\/runs\/[1-9][0-9]*$/.test(value.run || '');
export function cutoverGate(config) {
  const record = config.cutover;
  if (record?.schemaVersion === 'pulse.website-cutover.v3') return ownerHandoff(config);
  if (record?.schemaVersion === 'pulse.website-cutover.v2') {
    if (record.mode !== 'maintenance-window' || record.status !== 'approved'
        || record.downtimeAccepted !== true || record.backupSaved !== true
        || !sha(record.snapshotSha256) || config.recoveryApprovals?.[record.snapshotSha256] !== 'operator-storage-capture'
        || !/^[a-f0-9]{40}$/.test(record.sourceCommit || '') || !record.reviewedBy || !Number.isFinite(Date.parse(record.reviewedAt))
        || record.writer?.previous !== 'pulse-compute/pulse' || record.writer.next !== config.repository
        || record.writer.oldDisabled !== true || record.writer.oldRunsDrained !== true) throw new Error('Reviewed maintenance-window cutover and saved backup required');
    exactGate(config, record);
    return record;
  }
  if (!record || record.schemaVersion !== 'pulse.website-cutover.v1' || record.status !== 'approved'
      || !sha(record.snapshotSha256) || config.recoveryApprovals?.[record.snapshotSha256] !== 'protected-storage-capture' || !/^[a-f0-9]{40}$/.test(record.sourceCommit || '')
      || !/^https:\/\/(?!pulsecompute\.io(?:\/|$))[^/]+$/.test(record.stagingOrigin || '')
      || !/^pulse-web06-staging-[a-z0-9-]+$/.test(record.stagingPrefix || '')
      || !record.reviewedBy || !Number.isFinite(Date.parse(record.reviewedAt))
      || !record.writer || record.writer.previous !== 'pulse-compute/pulse' || record.writer.next !== config.repository
      || record.writer.oldDisabled !== true || record.writer.oldRunsDrained !== true || !evidence(record.writer.evidence)
      || !['backup', 'restore', 'routes', 'browser', 'rollback', 'cdn', 'consumers'].every((name) => evidence(record.evidence?.[name]))) throw new Error('Reviewed WEB-06 cutover evidence required');
  exactGate(config, record);
  for (const phase of ['landing', 'docs']) {
    const retained = record.rollback?.[phase], entry = config.retainedArtifacts?.[retained];
    if (!sha(retained) || !entry || !sha(entry.candidateSha256) || !/^[a-f0-9]{40}$/.test(entry.websiteCommit || '')
        || !/^[a-f0-9]{40}$/.test(entry.sourceCommit || '')) throw new Error(`Cutover lacks durable ${phase} rollback identity`);
  }
  return record;
}
function exactGate(config, record) {
  for (const version of ['1.0.0-beta.7', '1.0.0-beta.6', '1.0.0-beta.4', '1.0.0-beta.3', '1.0.0-beta.2', '1.0.0-beta.1']) {
    const entry = config.exactReleases[version];
    if (!entry || !/^[a-f0-9]{40}$/.test(entry.sourceCommit || '') || !sha(entry.receiptSha256)
        || entry.receiptPath !== `deployments/exact/v${version}.json`) throw new Error(`Cutover lacks reviewed exact release: ${version}`);
  }
  if (config.exactReleases['1.0.0-beta.7'].sourceCommit !== record.sourceCommit) throw new Error('Cutover source identity differs');
  if (config.exactReleases['1.0.0-beta.5']) throw new Error('Unpublished beta.5 cannot acquire an exact approval');
}

