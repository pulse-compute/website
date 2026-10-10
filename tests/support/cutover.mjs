export function approvedCutover() {
  const sourceCommit = 'b'.repeat(40), sha256 = 'c'.repeat(64), proof = { run: 'https://github.com/pulse-compute/website/actions/runs/42', sha256 };
  return { schemaVersion: 'pulse.website-cutover.v1', status: 'approved', snapshotSha256: sha256, sourceCommit,
    stagingOrigin: 'https://staging.invalid', stagingPrefix: 'pulse-web06-staging-test', reviewedBy: 'synthetic-unit-fixture', reviewedAt: '2026-10-10T00:00:00Z',
    rollback: { landing: sha256, docs: sha256 },
    writer: { previous: 'pulse-compute/pulse', next: 'pulse-compute/website', oldDisabled: true, oldRunsDrained: true, evidence: proof },
    evidence: Object.fromEntries(['backup', 'restore', 'routes', 'browser', 'rollback', 'cdn', 'consumers'].map((name) => [name, { ...proof }])) };
}
export function approvedExact() {
  return Object.fromEntries(['7', '6', '4', '3', '2', '1'].map((v) => [`1.0.0-beta.${v}`, { sourceCommit: 'b'.repeat(40), receiptPath: `deployments/exact/v1.0.0-beta.${v}.json`, receiptSha256: 'c'.repeat(64) }]));
}
export function approvedRetained() {
  return { ['c'.repeat(64)]: { candidateSha256: 'd'.repeat(64), websiteCommit: 'a'.repeat(40), sourceCommit: 'b'.repeat(40) } };
}
