import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ownerHandoff, verifyPreviousWriterIdle, originExactProof, previousWriterIdentity } from '../scripts/owner-handoff.mjs';
import { productionGuard } from '../scripts/delivery.mjs';
import { hash, cache } from '../scripts/artifact.mjs';
const config = JSON.parse(readFileSync(new URL('../deployment.json', import.meta.url)));
test('owner recovery has no invented snapshot proof and still requires protected dispatch', () => {
  ownerHandoff(config);
  assert.equal(config.productionEnabled, true);
  assert.equal(config.activeWriter, config.repository);
  assert.deepEqual(config.recoveryApprovals, {});
  assert.throws(() => productionGuard(config), /Protected/);
  for (const change of [r => r.backup = 'verified', r => r.snapshotSha256 = 'a'.repeat(64), r => r.writer.oldRunsDrained = true,
    r => r.writer.checkBeforeDispatch = false, r => r.sourceCommit = '0'.repeat(40)]) {
    const c = structuredClone(config); change(c.cutover); assert.throws(() => ownerHandoff(c));
  }
});
test('live previous-writer gate rejects enabled workflow, pending jobs and unavailable API', async () => {
  const response = (value) => ({ ok: true, json: async () => value });
  const idle = async url => response(url.includes('/runs?') ? { total_count: 0, workflow_runs: [] } : { ...previousWriterIdentity(), state: 'disabled_manually' });
  assert.deepEqual(await verifyPreviousWriterIdle(config, idle), { disabled: true, idle: true });
  await assert.rejects(verifyPreviousWriterIdle(config, async () => response({ ...previousWriterIdentity(), state: 'active' })), /disabled/);
  for (const status of ['queued','in_progress','waiting','pending','requested']) {
    await assert.rejects(verifyPreviousWriterIdle(config, async url => url.includes(`status=${status}&`)
      ? response({ total_count: 1, workflow_runs: [{}] }) : idle(url)), /not idle/);
  }
  await assert.rejects(verifyPreviousWriterIdle(config, async () => ({ ok: false, status: 403 })), /403/);
});
function origin() {
  const version = config.productionSource.releaseVersion, prefix = `v${version}/`;
  const objects = ['index.html','getting-started/index.html','reference/cli/index.html','release-manifest.json','site-version-manifest.json']
    .map(file => ({ relativePath: prefix + file, bytes: 2, sha256: hash(Buffer.from('{}')) })).sort((a,b) => a.relativePath.localeCompare(b.relativePath));
  const receipt = { schemaVersion: 'pulse.documentation-deployment-receipt.v1', releaseVersion: version, releaseTag: `v${version}`,
    source: { commit: config.productionSource.commit, ref: `refs/tags/v${version}` }, objectPrefix: 'pulse', exactVersionRoot: `v${version}`,
    exactVersionObjectCount: objects.length, exactVersionTreeSha256: hash(Buffer.from(objects.map(e => `${e.sha256}  ${e.relativePath}\n`).join(''))), objects };
  const data = new Map(objects.map(e => ['pulse/' + e.relativePath, { body: Buffer.from('{}'), cacheControl: cache.immutable, contentType: e.relativePath.endsWith('.json') ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8' }]));
  const setReceipt = () => data.set(`pulse/deployments/v${version}.json`, { body: Buffer.from(JSON.stringify(receipt)) });
  setReceipt();
  return { receipt, data, setReceipt, adapter: { read: async key => data.get(key), put: () => { throw new Error('Origin verification must not write'); } } };
}
test('origin proof verifies original receipt and every listed exact object without backup or writes', async () => {
  const f = origin(), candidate = { manifest: { source: config.productionSource } };
  const proof = await originExactProof(candidate, config, f.adapter);
  assert.equal(proof.objects.length, 5); assert.match(proof.receiptSha256, /^[a-f0-9]{64}$/);
  f.data.get('pulse/' + f.receipt.objects[0].relativePath).body = Buffer.from('changed');
  await assert.rejects(originExactProof(candidate, config, f.adapter), /bytes\/metadata differ/);
});
test('origin proof rejects missing receipt, wrong source, malformed inventory and mutable exact metadata', async () => {
  const candidate = { manifest: { source: config.productionSource } };
  await assert.rejects(originExactProof(candidate, config, { read: async () => null }), /receipt required/);
  for (const mutate of [f => f.receipt.source.commit = '0'.repeat(40), f => f.receipt.objects.reverse(),
    f => f.receipt.exactVersionTreeSha256 = '0'.repeat(64), f => f.receipt.objects.push(f.receipt.objects[0]),
    f => f.data.get('pulse/' + f.receipt.objects[0].relativePath).cacheControl = cache.mutable]) {
    const f = origin(); mutate(f); f.setReceipt(); await assert.rejects(originExactProof(candidate, config, f.adapter));
  }
});

test('source retirement uses reviewed numeric identity and never treats absence as retirement', async () => {
  const urls = [];
  const response = value => ({ ok: true, json: async () => value });
  const fetcher = async url => {
    urls.push(url);
    assert.match(url, /workflows\/328773030(?:\/runs\?|$)/);
    return response(url.includes('/runs?') ? { total_count: 0, workflow_runs: [] }
      : { ...previousWriterIdentity(), state: 'disabled_manually' });
  };
  await verifyPreviousWriterIdle(config, fetcher);
  assert.equal(urls.length, 6);
  for (const status of [404, 401, 403, 500]) await assert.rejects(
    verifyPreviousWriterIdle(config, async () => ({ ok: false, status })), new RegExp(`HTTP ${status}`));
  for (const workflow of [ {}, { ...previousWriterIdentity(), state: 'unknown' },
    { id: 1, path: previousWriterIdentity().path, state: 'disabled_manually' } ]) {
    await assert.rejects(verifyPreviousWriterIdle(config, async () => response(workflow)));
  }
  const record = JSON.parse(readFileSync(new URL('../pulse-writer-retirement.json', import.meta.url)));
  for (const change of [r => r.absencePolicy = 'accept', r => r.historicalRefs = 'retired',
    r => r.dispatchRequirement = 'owner-attestation', r => r.previousWorkflow.id = 1]) {
    const changed = structuredClone(record); change(changed); assert.throws(() => previousWriterIdentity(changed));
  }
});


test('explicit deleted workflow requires matching identity and all five idle checks', async () => {
  const response = value => ({ ok: true, json: async () => value });
  const urls = [];
  const deleted = async url => {
    urls.push(url);
    return response(url.includes('/runs?') ? { total_count: 0, workflow_runs: [] }
      : { ...previousWriterIdentity(), state: 'deleted' });
  };
  assert.deepEqual(await verifyPreviousWriterIdle(config, deleted), { deleted: true, idle: true });
  assert.equal(urls.length, 6);
  for (const status of ['queued', 'in_progress', 'waiting', 'pending', 'requested']) {
    await assert.rejects(verifyPreviousWriterIdle(config, async url => url.includes(`status=${status}&`)
      ? response({ total_count: 1, workflow_runs: [{}] }) : deleted(url)), /not idle/);
  }
  for (const identity of [{ id: 1, path: previousWriterIdentity().path },
    { id: previousWriterIdentity().id, path: '.github/workflows/other.yml' }]) {
    await assert.rejects(verifyPreviousWriterIdle(config, async () => response({ ...identity, state: 'deleted' })), /identity differs/);
  }
});
