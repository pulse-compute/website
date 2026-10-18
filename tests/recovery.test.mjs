import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { hash, json, files, cache } from '../scripts/artifact.mjs';
import { capture, verifyRecovery, backup, fetchRecovery, restore, registerExact, exactReceipts, verifySnapshotPublic } from '../scripts/recovery.mjs';
import { filesystemAdapter, validateConfig, stagingGuard, productionGuard, captureAwsAdapter, backupAwsAdapter, preservationAwsAdapter, awsAdapter } from '../scripts/delivery.mjs';
import { prepareMaintenanceConfig, rollbackMaintenance, main as maintenanceMain, outsideCheckout } from '../scripts/maintenance.mjs';
import { maintenanceAwsAdapter } from '../scripts/delivery.mjs';
import { cutoverGate } from '../scripts/cutover.mjs';
import { combinePolicies } from '../scripts/cdn-plan.mjs';
import { approvedCutover, approvedExact, approvedRetained } from './support/cutover.mjs';
const instant = { attempts: 1, delayMs: 0 }, sha = 'b'.repeat(40);
async function fixture(t, full = false) {
  const root = mkdtempSync(join(tmpdir(), 'web06-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  const storage = join(root, 'source'), adapter = filesystemAdapter(storage), objects = new Map();
  const put = async (path, body = Buffer.from(path), extra = {}) => {
    if (!Buffer.isBuffer(body)) body = json(body);
    const headers = { ContentType: path.endsWith('.json') ? 'application/json' : path.endsWith('.css') ? 'text/css' : 'text/html', CacheControl: path === '404.html' ? cache.notFound : path.startsWith('v') || path.startsWith('deployments/') ? cache.immutable : cache.mutable, Metadata: { original: 'retained' }, ...extra };
    const item = { body, contentType: headers.ContentType, cacheControl: headers.CacheControl, headers, bytes: body.length, sha256: hash(body) }; objects.set(path, item); await adapter.put('pulse/' + path, body, item);
  };
  const segments = (full ? ['7', '6', '4', '3', '2', '1'] : ['7', '6']).map((v) => 'v1.0.0-beta.' + v);
  for (const segment of segments) for (const path of ['index.html', 'getting-started/index.html', 'reference/cli/index.html', 'release-manifest.json', 'site-version-manifest.json', 'assets/site.css', 'assets/site.js']) {
    await put(`${segment}/${path}`, path === 'release-manifest.json' ? { releaseVersion: segment.slice(1) } : path === 'site-version-manifest.json' ? { releaseVersion: segment.slice(1) } : Buffer.from(segment + '/' + path));
  }
  await put('v1.0.0-beta.6/assets/site.css', Buffer.from('original css'), { ContentLanguage: 'en', ContentDisposition: 'inline', Expires: '2099-01-01T00:00:00+00:00', Metadata: { custom: 'original' } });
  for (const path of ['index.html', '404.html', 'latest/index.html', 'latest/getting-started/index.html', 'favicon.svg', 'site-manifest.json', 'public-site-manifest.json']) await put(path);
  await put('versions.json', { schemaVersion: 'pulse.documentation-versions.v1', latest: '1.0.0-beta.7', versions: segments.map((segment) => ({ version: segment.slice(1), segment })) });
  await put('v1.0.0-beta.5/partial.txt', Buffer.from('preserve unknown beta5 object'));
  const exact = [...objects].filter(([path]) => path.startsWith(segments[0] + '/')).sort(([a], [b]) => a.localeCompare(b)).map(([relativePath, item]) => ({ relativePath, bytes: item.bytes, sha256: item.sha256 }));
  await put('deployments/v1.0.0-beta.7.json', { schemaVersion: 'pulse.documentation-deployment-receipt.v1', releaseVersion: '1.0.0-beta.7', releaseTag: 'v1.0.0-beta.7', source: { commit: sha, ref: 'refs/tags/v1.0.0-beta.7' }, objectPrefix: 'pulse', exactVersionRoot: segments[0], exactVersionObjectCount: exact.length, exactVersionTreeSha256: hash(Buffer.from(exact.map((item) => `${item.sha256}  ${item.relativePath}\n`).join(''))), objects: exact });
  const archives = segments.slice(1).map((segment) => {
    const archive = [...objects].filter(([path]) => path.startsWith(segment + '/')).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return { segment, sourceCommit: sha, fileCount: archive.length, bytes: archive.reduce((sum, [, item]) => sum + item.bytes, 0), treeSha256: hash(Buffer.from(archive.map(([path, item]) => `${path.slice(segment.length + 1)}\0${item.bytes}\0${item.sha256}\n`).join(''))) };
  });
  const plan = { schemaVersion: 'pulse.website-recovery-plan.v1', releaseVersion: '1.0.0-beta.7', sourceCommit: sha, unpublishedVersions: ['1.0.0-beta.5'], archives };
  adapter.list = async () => files(join(storage, 'objects/pulse'));
  const config = { ...JSON.parse(readFileSync(new URL('../staging.json', import.meta.url))), stagingEnabled: true };
  return { root, adapter, plan, provenance: 'protected-storage-capture', config, objects, put, output: join(root, 'capture'), retryOptions: instant };
}
test('capture authenticates legacy beta7 receipt and full archive trees, preserving beta5 keys and metadata', async (t) => {
  const f = await fixture(t), recovery = await capture(f), receipts = exactReceipts(recovery);
  assert.equal(receipts.length, 2); assert.equal(recovery.manifest.objects.length, f.objects.size);
  assert.ok(recovery.manifest.objects.some((item) => item.path.startsWith('v1.0.0-beta.5/')));
  const item = recovery.manifest.objects.find((item) => item.path.endsWith('beta.6/assets/site.css'));
  assert.equal(item.headers.ContentLanguage, 'en'); assert.equal(item.headers.Metadata.custom, 'original');
  assert.equal(JSON.parse(receipts[0].body).sourceCommit, sha);
});
test('capture rejects changed archive bytes, a rebuilt beta7 tree, missing keys and inventory churn', async (t) => {
  const f = await fixture(t); await f.put('v1.0.0-beta.6/assets/site.css', Buffer.from('rebuilt'));
  await assert.rejects(capture(f), /archive differs/);
  const g = await fixture(t); await g.put('v1.0.0-beta.7/index.html', Buffer.from('fresh rebuild'));
  await assert.rejects(capture(g), /legacy receipt mismatch/);
  const h = await fixture(t); let calls = 0; const list = h.adapter.list; h.adapter.list = async () => ++calls === 1 ? list() : [];
  await assert.rejects(capture(h), /inventory changed/);
  const j = await fixture(t); const read = j.adapter.read; j.adapter.read = async (key) => key === 'pulse/index.html' ? null : read(key);
  await assert.rejects(capture(j), /disappeared/);
});
test('externally pinned recovery rejects body, manifest, sidecar, extra and symlink tampering', async (t) => {
  const f = await fixture(t), recovery = await capture(f);
  assert.throws(() => verifyRecovery(recovery.root, 'f'.repeat(64)), /authentication/);
  writeFileSync(join(recovery.root, 'objects/index.html'), 'tampered'); assert.throws(() => verifyRecovery(recovery.root, recovery.digest), /bytes/);
  writeFileSync(join(recovery.root, 'objects/index.html'), f.objects.get('index.html').body);
  writeFileSync(join(recovery.root, 'plan.json'), json({ ...f.plan, sourceCommit: 'a'.repeat(40) })); assert.throws(() => verifyRecovery(recovery.root, recovery.digest), /plan/);
  writeFileSync(join(recovery.root, 'plan.json'), json(f.plan)); writeFileSync(join(recovery.root, 'extra'), 'x'); assert.throws(() => verifyRecovery(recovery.root, recovery.digest), /unsealed/);
  rmSync(join(recovery.root, 'extra')); symlinkSync(join(recovery.root, 'objects/index.html'), join(recovery.root, 'extra')); assert.throws(() => verifyRecovery(recovery.root, recovery.digest), /Symlink/);
});
test('durable backup and independent fetch verify all bytes; interrupted backup resumes and collisions fail before writes', async (t) => {
  const f = await fixture(t), recovery = await capture(f), adapter = filesystemAdapter(join(f.root, 'backup'));
  let fail = true; const interrupted = { read: adapter.read, put: async (...args) => { if (fail && args[0].endsWith('/recovery.json')) throw new Error('interruption'); return adapter.put(...args); } };
  await assert.rejects(backup({ root: recovery.root, approvedDigest: recovery.digest, adapter: interrupted, retryOptions: instant }), /interruption/);
  assert.equal(await adapter.read(`pulse-web06-backup/${recovery.digest}/recovery.json`), null); fail = false;
  await backup({ root: recovery.root, approvedDigest: recovery.digest, adapter: interrupted, retryOptions: instant });
  const fetched = await fetchRecovery({ output: join(f.root, 'fetched'), approvedDigest: recovery.digest, adapter, retryOptions: instant }); assert.deepEqual(fetched.manifest, recovery.manifest);
  const key = `pulse-web06-backup/${recovery.digest}/objects/index.html`; await adapter.put(key, Buffer.from('collision'), { contentType: 'x', cacheControl: 'x' }); let writes = 0;
  await assert.rejects(backup({ root: recovery.root, approvedDigest: recovery.digest, adapter: { read: adapter.read, put: async () => writes++ }, retryOptions: instant }), /collision/); assert.equal(writes, 0);
});
test('isolated restore preflights collisions and preserves all metadata; rollback never deletes newer assets/exact objects', async (t) => {
  const f = await fixture(t), recovery = await capture(f), adapter = filesystemAdapter(join(f.root, 'stage'));
  const report = await restore({ root: recovery.root, approvedDigest: recovery.digest, config: f.config, adapter, retryOptions: instant });
  assert.equal(Object.keys(report.exactReleases).length, 2);
  const key = f.config.objectPrefix + '/v1.0.0-beta.6/assets/site.css'; assert.deepEqual((await adapter.read(key)).headers, f.objects.get('v1.0.0-beta.6/assets/site.css').headers);
  await adapter.put(f.config.objectPrefix + '/index.html', Buffer.from('new landing'), { contentType: 'text/html', cacheControl: cache.mutable });
  await adapter.put(f.config.objectPrefix + '/_astro/new.css', Buffer.from('keep new'), { contentType: 'text/css', cacheControl: cache.immutable });
  await restore({ root: recovery.root, approvedDigest: recovery.digest, config: f.config, adapter, mutableOnly: true, retryOptions: instant });
  assert.equal((await adapter.read(f.config.objectPrefix + '/index.html')).body.toString(), 'index.html'); assert.ok(await adapter.read(f.config.objectPrefix + '/_astro/new.css')); assert.ok(await adapter.read(key));
  await assert.rejects(restore({ root: recovery.root, approvedDigest: recovery.digest, config: JSON.parse(readFileSync(new URL('../deployment.json', import.meta.url))), adapter, retryOptions: instant }), /isolated/);
  await adapter.put(key, Buffer.from('wrong'), { contentType: 'text/css', cacheControl: cache.immutable }); let writes = 0;
  await assert.rejects(restore({ root: recovery.root, approvedDigest: recovery.digest, config: f.config, adapter: { read: adapter.read, put: async () => writes++ }, retryOptions: instant }), /collision/); assert.equal(writes, 0);
});
test('preservation registration requires reviewed snapshot and compares every original object before additive receipts', async (t) => {
  const f = await fixture(t), recovery = await capture(f); let writes = [];
  const adapter = { read: f.adapter.read, put: async (...args) => { writes.push(args[0]); return f.adapter.put(...args); } };
  await assert.rejects(registerExact({ root: recovery.root, approvedDigest: recovery.digest, config: {}, adapter, retryOptions: instant }), /approval/); assert.equal(writes.length, 0);
  const config = { recoveryApprovals: { [recovery.digest]: 'protected-storage-capture' } };
  const report = await registerExact({ root: recovery.root, approvedDigest: recovery.digest, config, adapter, retryOptions: instant });
  assert.equal(Object.keys(report.exactReleases).length, 2); assert.ok(writes.every((key) => key.startsWith('pulse/deployments/exact/')));
  const originalReceipt = await f.adapter.read('pulse/deployments/v1.0.0-beta.7.json'); assert.equal(hash(originalReceipt.body), f.objects.get('deployments/v1.0.0-beta.7.json').sha256);
  writes = []; await f.put('v1.0.0-beta.6/assets/site.css', Buffer.from('changed'));
  await assert.rejects(registerExact({ root: recovery.root, approvedDigest: recovery.digest, config, adapter, retryOptions: instant }), /preservation bytes/); assert.equal(writes.length, 0);
});
test('staging cannot name production authority; production activation requires all reviewed evidence and drained old writer', () => {
  const stage = JSON.parse(readFileSync(new URL('../staging.json', import.meta.url))), production = { ...JSON.parse(readFileSync(new URL('../deployment.json', import.meta.url))), productionEnabled: false, activeWriter: 'pulse-compute/pulse', cutover: null };
  for (const changed of [{ origin: 'https://pulsecompute.io' }, { objectPrefix: 'pulse' }, { productionEnabled: true }]) assert.throws(() => validateConfig({ ...stage, ...changed }), /staging/);
  assert.throws(() => stagingGuard(stage), /disabled/); assert.throws(() => productionGuard(production), /disabled/);
  const config = { ...production, productionEnabled: true, activeWriter: production.repository };
  assert.throws(() => productionGuard(config), /cutover/);
  config.cutover = approvedCutover(); config.exactReleases = approvedExact(); config.retainedArtifacts = approvedRetained(); config.recoveryApprovals = { ['c'.repeat(64)]: 'protected-storage-capture' };
  const env = { GITHUB_REPOSITORY: config.repository, GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_WORKFLOW_REF: `${config.repository}/.github/workflows/website-deploy.yml@refs/heads/main`, PULSE_DEPLOYMENT_ENVIRONMENT: config.environment };
  productionGuard(config, env); config.cutover.writer.oldRunsDrained = false; assert.throws(() => productionGuard(config, env), /cutover/); config.cutover.writer.oldRunsDrained = true;
  delete config.cutover.evidence.rollback; assert.throws(() => productionGuard(config, env), /cutover/);
});
const recoveryEnv = { GITHUB_REPOSITORY: 'pulse-compute/website', GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_WORKFLOW_REF: 'pulse-compute/website/.github/workflows/website-recovery.yml@refs/heads/main', PULSE_DEPLOYMENT_ENVIRONMENT: 'website-recovery', FASTLY_OBJECT_STORAGE_BUCKET: 'pulse-live', FASTLY_OBJECT_STORAGE_REGION: 'us-east-1', FASTLY_OBJECT_STORAGE_ENDPOINT: 'https://us-east-1.object.fastlystorage.app', FASTLY_OBJECT_STORAGE_ACCESS_KEY_ID: 'named', FASTLY_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'named-secret' };
test('production capture adapter scopes paginated listing and cannot write; preservation adapter only permits exact receipts', async () => {
  const calls = [], run = (_, args) => { calls.push(args); return args[0] === '--version' ? 'aws-cli/2.0' : JSON.stringify({ Contents: [{ Key: 'pulse/index.html' }], IsTruncated: false }); };
  const capture = captureAwsAdapter(recoveryEnv, run); assert.deepEqual(await capture.list(), ['index.html']);
  await assert.rejects(capture.put('pulse/index.html', Buffer.from('x'), {}), /Read-only/); assert.ok(calls.every((args) => !args.includes('put-object') && !args.includes('delete-object')));
  const register = preservationAwsAdapter(recoveryEnv, run); await assert.rejects(register.put('pulse/v1.0.0-beta.7/index.html', Buffer.from('x'), {}), /Only exact/);
  assert.throws(() => backupAwsAdapter({ ...recoveryEnv, FASTLY_BACKUP_BUCKET: 'pulse-live' }, run), /Independent/);
  assert.throws(() => captureAwsAdapter({ ...recoveryEnv, GITHUB_REF: 'refs/pull/1/merge' }, run), /context/);
});
test('snapshot public checks require every known version, CLI HEAD, root manifests and branded missing-route status', async (t) => {
  const f = await fixture(t), recovery = await capture(f), probes = [];
  const fetcher = async (url, options) => {
    const path = new URL(url).pathname; probes.push([path, options.method]); let key = path.slice(1); if (!key || key.endsWith('/')) key += 'index.html';
    const missing = path.includes('web06-missing'); if (missing) key = '404.html'; const item = f.objects.get(key);
    return new Response(options.method === 'HEAD' ? null : item.body, { status: missing ? 404 : 200, headers: { 'x-served-by': 'fixture-cdn', 'content-type': item.contentType, 'cache-control': item.cacheControl, 'content-length': String(item.bytes) } });
  };
  const report = await verifySnapshotPublic(recovery, f.config, fetcher, instant); assert.equal(report.beta5ExistingKeys, true);
  assert.ok(probes.some(([path, method]) => path.includes('beta.6/reference/cli/') && method === 'HEAD'));
  assert.ok(probes.some(([path]) => path === '/site-manifest.json'));
  await assert.rejects(verifySnapshotPublic(recovery, f.config, async () => new Response('wrong'), instant), /metadata/);
});
test('CSP plan combines independently retained hashes without broadening embedding or exceeding reviewed headers', () => {
  const policy = { contentSecurityPolicy: "default-src 'self'; script-src 'self' 'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='; style-src 'self'; frame-ancestors 'none'", demoContentSecurityPolicy: "default-src 'self'; script-src 'self'; frame-ancestors 'self'" };
  const next = { ...policy, contentSecurityPolicy: policy.contentSecurityPolicy.replace('AAA=', 'BBB=') };
  const combined = combinePolicies([policy, next], 8192); assert.ok(combined.contentSecurityPolicy.includes('BBB=')); assert.ok(combined.contentSecurityPolicy.includes('AAA='));
  assert.throws(() => combinePolicies([policy, next], 10), /budget/);
  assert.throws(() => combinePolicies([policy, { ...policy, contentSecurityPolicy: policy.contentSecurityPolicy.replace("frame-ancestors 'none'", "frame-ancestors 'self'") }], 8192), /authority/);
  assert.throws(() => combinePolicies([{ ...policy, contentSecurityPolicy: "script-src 'unsafe-inline'; frame-ancestors 'none'" }], 8192), /authority/);
});

test('durable candidate authenticates live CI before backup, then uses reviewed digest and original identity after expiry', async (t) => {
  const { artifactFixture } = await import('./support/artifact.mjs');
  const { retain, retainedApproval } = await import('../scripts/recovery.mjs');
  const f = artifactFixture(t), candidate = f.candidate;
  const binding = { schemaVersion: 'pulse.website-artifact-binding.v1', repository: 'pulse-compute/website', commit: candidate.manifest.website.commit, runId: 42, attempt: 1, artifactId: 99, archiveDigest: 'sha256:' + 'c'.repeat(64), name: `website-${candidate.manifest.website.commit}-42-1`, candidateDigest: candidate.digest };
  const run = { id: 42, run_attempt: 1, head_sha: binding.commit, event: 'push', head_branch: 'main', repository: { full_name: binding.repository }, head_repository: { full_name: binding.repository }, path: '.github/workflows/checks.yml', status: 'completed', conclusion: 'success' };
  const meta = { id: 99, name: binding.name, digest: binding.archiveDigest, expired: false, expires_at: '2099-01-01T00:00:00Z', workflow_run: { id: 42, head_sha: binding.commit, head_branch: 'main' } };
  const api = async (path) => path.includes('/actions/runs/') ? run : meta;
  const recovery = await retain({ artifact: f.artifact, binding, output: join(f.root, 'retained'), api });
  const adapter = filesystemAdapter(join(f.root, 'backup'));
  await backup({ root: recovery.root, approvedDigest: recovery.digest, adapter, retryOptions: instant });
  meta.expired = true;
  await assert.rejects(retain({ artifact: f.artifact, binding, output: join(f.root, 'expired'), api }), /retention/);
  const fetched = await fetchRecovery({ output: join(f.root, 'recovered'), approvedDigest: recovery.digest, adapter, retryOptions: instant });
  assert.throws(() => retainedApproval(fetched, { retainedArtifacts: {} }), /approval/);
  const config = { retainedArtifacts: { [recovery.digest]: { candidateSha256: candidate.digest, websiteCommit: binding.commit, sourceCommit: candidate.manifest.source.commit } } };
  assert.equal(retainedApproval(fetched, config).digest, candidate.digest);
  const changed = JSON.parse(readFileSync(join(fetched.root, 'binding.json'))); changed.attempt = 2; writeFileSync(join(fetched.root, 'binding.json'), json(changed));
  assert.throws(() => verifyRecovery(fetched.root, recovery.digest), /provenance/);
});

test('initial production rollback only restores reviewed mutable snapshot after exact preservation checks', async (t) => {
  const f = await fixture(t), recovery = await capture(f);
  const production = { ...JSON.parse(readFileSync(new URL('../deployment.json', import.meta.url))), cutover: { ...approvedCutover(), snapshotSha256: recovery.digest }, exactReleases: approvedExact(), retainedArtifacts: approvedRetained(), recoveryApprovals: { ['c'.repeat(64)]: 'protected-storage-capture' } };
  production.recoveryApprovals = { [recovery.digest]: 'protected-storage-capture' };
  await f.adapter.put('pulse/index.html', Buffer.from('new website'), { contentType: 'text/html', cacheControl: cache.mutable });
  await f.adapter.put('pulse/_astro/new.css', Buffer.from('retain newer asset'), { contentType: 'text/css', cacheControl: cache.immutable });
  const report = await restore({ root: recovery.root, approvedDigest: recovery.digest, config: production, adapter: f.adapter, mutableOnly: true, productionRollback: true, retryOptions: instant });
  assert.equal(report.productionRollback, true); assert.equal((await f.adapter.read('pulse/index.html')).body.toString(), 'index.html'); assert.ok(await f.adapter.read('pulse/_astro/new.css'));
  production.cutover.snapshotSha256 = 'f'.repeat(64); production.recoveryApprovals['f'.repeat(64)] = 'protected-storage-capture';
  await assert.rejects(restore({ root: recovery.root, approvedDigest: recovery.digest, config: production, adapter: f.adapter, mutableOnly: true, productionRollback: true, retryOptions: instant }), /rollback snapshot/);
  production.cutover.snapshotSha256 = recovery.digest; await f.put('v1.0.0-beta.6/assets/site.css', Buffer.from('wrong')); let writes = 0;
  await assert.rejects(restore({ root: recovery.root, approvedDigest: recovery.digest, config: production, adapter: { read: f.adapter.read, put: async () => writes++ }, mutableOnly: true, productionRollback: true, retryOptions: instant }), /preservation differs/); assert.equal(writes, 0);
});

test('recapture reuses original immutable preservation receipts rather than replacing same-version provenance', async (t) => {
  const f = await fixture(t), first = await capture(f);
  await registerExact({ root: first.root, approvedDigest: first.digest, config: { recoveryApprovals: { [first.digest]: 'protected-storage-capture' } }, adapter: f.adapter, retryOptions: instant });
  const second = await capture({ ...f, output: join(f.root, 'recaptured') });
  assert.notEqual(first.digest, second.digest);
  assert.deepEqual(exactReceipts(second).map((item) => item.sha256), exactReceipts(first).map((item) => item.sha256));
});

test('AWS read/put preserves recorded response and user metadata with no ambient upload authority', async () => {
  const config = { ...JSON.parse(readFileSync(new URL('../staging.json', import.meta.url))), stagingEnabled: true };
  const env = { ...recoveryEnv, GITHUB_WORKFLOW_REF: 'pulse-compute/website/.github/workflows/website-stage.yml@refs/heads/main', PULSE_DEPLOYMENT_ENVIRONMENT: 'website-staging' };
  const expected = { ContentType: 'text/css', CacheControl: cache.immutable, ContentLanguage: 'en', ContentDisposition: 'inline', Expires: '2099-01-01T00:00:00Z', Metadata: { original: 'custom' } };
  let uploaded;
  const adapter = awsAdapter(config, env, (_, args, options) => {
    assert.equal(options.env.FASTLY_OBJECT_STORAGE_SECRET_ACCESS_KEY, undefined);
    if (args[0] === '--version') return 'aws-cli/2.0';
    if (args.includes('put-object')) { uploaded = JSON.parse(readFileSync(args[args.indexOf('--cli-input-json') + 1].slice(7))); return '{}'; }
    if (args.includes('head-object')) return JSON.stringify(expected);
    if (args.includes('get-object')) { writeFileSync(args.at(-1), 'original css'); return '{}'; }
    throw new Error('Unexpected storage operation');
  });
  await adapter.put(config.objectPrefix + '/test.css', Buffer.from('original css'), { headers: expected });
  assert.deepEqual(uploaded, { Bucket: env.FASTLY_OBJECT_STORAGE_BUCKET, Key: config.objectPrefix + '/test.css', ...expected });
  const stored = await adapter.read(config.objectPrefix + '/test.css'); assert.deepEqual(stored.headers, expected); assert.equal(stored.body.toString(), 'original css');
});

test('filesystem simulations are labeled and rejected for production registration and initial rollback', async (t) => {
  const f = await fixture(t), recovery = await capture({ ...f, provenance: undefined });
  assert.equal(recovery.manifest.provenance, 'filesystem-simulation');
  let writes = 0; const adapter = { read: f.adapter.read, put: async () => writes++ };
  await assert.rejects(registerExact({ root: recovery.root, approvedDigest: recovery.digest, config: { recoveryApprovals: { [recovery.digest]: 'protected-storage-capture' } }, adapter, retryOptions: instant }), /approval/);
  const production = { ...JSON.parse(readFileSync(new URL('../deployment.json', import.meta.url))), cutover: { ...approvedCutover(), snapshotSha256: recovery.digest }, exactReleases: approvedExact(), retainedArtifacts: approvedRetained(), recoveryApprovals: { [recovery.digest]: 'protected-storage-capture' } };
  await assert.rejects(restore({ root: recovery.root, approvedDigest: recovery.digest, config: production, adapter, mutableOnly: true, productionRollback: true, retryOptions: instant }), /simulated/); assert.equal(writes, 0);
});

test('filesystem metadata cannot replace the actual body used for capture and verification', async (t) => {
  const f = await fixture(t), path = join(f.root, 'source/metadata/pulse/index.html.json');
  const metadata = JSON.parse(readFileSync(path)); metadata.body = 'counterfeit'; writeFileSync(path, json(metadata));
  assert.equal((await f.adapter.read('pulse/index.html')).body.toString(), 'index.html');
  const recovery = await capture(f); assert.equal(readFileSync(join(recovery.root, 'objects/index.html'), 'utf8'), 'index.html');
});

async function maintenanceFixture(t) {
  const f = await fixture(t, true), recovery = await capture({ ...f, provenance: 'operator-storage-capture' });
  const config = prepareMaintenanceConfig({ config: { ...JSON.parse(readFileSync(new URL('../deployment.json', import.meta.url))), productionSource: { releaseVersion: f.plan.releaseVersion, tag: `v${f.plan.releaseVersion}`, commit: f.plan.sourceCommit } },
    recovery, reviewer: 'synthetic-operator-fixture', backupSaved: true, downtimeAccepted: true, writersStopped: true });
  return { ...f, recovery, config };
}
test('maintenance window derives all six exact receipts from actual saved bytes without staging or backup infrastructure', async (t) => {
  const f = await maintenanceFixture(t);
  assert.equal(Object.keys(f.config.exactReleases).length, 6);
  assert.equal(f.config.cutover.snapshotSha256, f.recovery.digest);
  assert.equal(f.config.cutover.stagingOrigin, undefined);
  assert.deepEqual(f.config.retainedArtifacts, {});
  const report = await registerExact({ root: f.recovery.root, approvedDigest: f.recovery.digest, config: f.config, adapter: f.adapter, retryOptions: instant });
  assert.deepEqual(report.exactReleases, f.config.exactReleases);
  for (const item of exactReceipts(f.recovery)) assert.equal(hash((await f.adapter.read('pulse/' + item.path)).body), item.sha256);
  assert.equal(f.config.recoveryApprovals[f.recovery.digest], 'operator-storage-capture');
  const env = { GITHUB_REPOSITORY: f.config.repository, GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_WORKFLOW_REF: `${f.config.repository}/.github/workflows/website-deploy.yml@refs/heads/main`, PULSE_DEPLOYMENT_ENVIRONMENT: 'website-production' };
  productionGuard(f.config, env);
  assert.throws(() => productionGuard(f.config, { ...env, GITHUB_REF: 'refs/pull/1/merge' }), /context/);
});
test('maintenance approval rejects missing backup, downtime, writer or exact preservation and never treats simulation as provider capture', async (t) => {
  const f = await maintenanceFixture(t), options = { config: f.config, recovery: f.recovery, reviewer: 'synthetic', backupSaved: true, downtimeAccepted: true, writersStopped: true };
  for (const field of ['backupSaved', 'downtimeAccepted', 'writersStopped']) assert.throws(() => prepareMaintenanceConfig({ ...options, [field]: false }), /required/);
  assert.throws(() => prepareMaintenanceConfig({ ...options, recovery: { ...f.recovery, manifest: { ...f.recovery.manifest, provenance: 'filesystem-simulation' } } }), /required/);
  for (const mutate of [(c) => c.cutover.backupSaved = false, (c) => c.cutover.downtimeAccepted = false,
    (c) => c.cutover.writer.oldRunsDrained = false, (c) => delete c.recoveryApprovals[f.recovery.digest], (c) => delete c.exactReleases['1.0.0-beta.1']]) {
    const c = structuredClone(f.config); mutate(c); assert.throws(() => cutoverGate(c));
  }
  assert.throws(() => prepareMaintenanceConfig({ ...options, config: { ...f.config, productionSource: { releaseVersion: '1.0.0-beta.9', tag: 'v1.0.0-beta.9', commit: '9'.repeat(40) } } }), /Saved snapshot does not preserve/);
  const old = { ...f.config, cutover: approvedCutover() };
  await assert.rejects(registerExact({ root: f.recovery.root, approvedDigest: f.recovery.digest, config: old, adapter: f.adapter, retryOptions: instant }), /approval/);
});
test('saved operator snapshot restores original root, favicon and aliases while preserving versions and newly uploaded assets', async (t) => {
  const f = await maintenanceFixture(t);
  await f.put('index.html', Buffer.from('new homepage')); await f.put('favicon.svg', Buffer.from('new favicon'));
  await f.put('latest/index.html', Buffer.from('new docs')); await f.put('_astro/new.css', Buffer.from('new hashed asset'));
  const report = await restore({ root: f.recovery.root, approvedDigest: f.recovery.digest, config: f.config, adapter: f.adapter, mutableOnly: true, productionRollback: true, retryOptions: instant });
  assert.equal(report.productionRollback, true);
  for (const path of ['index.html', 'favicon.svg', 'latest/index.html']) assert.equal((await f.adapter.read('pulse/' + path)).body.toString(), path);
  assert.equal((await f.adapter.read('pulse/_astro/new.css')).body.toString(), 'new hashed asset');
  assert.ok(await f.adapter.read('pulse/v1.0.0-beta.5/partial.txt'));
  writeFileSync(join(f.recovery.root, 'objects/index.html'), 'tampered'); let writes = 0;
  await assert.rejects(restore({ root: f.recovery.root, approvedDigest: f.recovery.digest, config: f.config, adapter: { read: f.adapter.read, put: async () => writes++ }, mutableOnly: true, productionRollback: true, retryOptions: instant }), /bytes mismatch/);
  assert.equal(writes, 0);
});
test('local maintenance adapter cannot replace workflow authority or mutate objects outside its operation', async (t) => {
  const f = await maintenanceFixture(t), env = Object.fromEntries(Object.entries(recoveryEnv).filter(([key]) => key.startsWith('FASTLY_'))), calls = [];
  const run = (_, args) => { calls.push(args); return args[0] === '--version' ? 'aws-cli/2.0' : JSON.stringify({ Contents: [{ Key: 'pulse/index.html' }], IsTruncated: false }); };
  assert.throws(() => maintenanceAwsAdapter('capture', f.config, { ...env, CI: 'true' }, run), /local operator/);
  assert.throws(() => maintenanceAwsAdapter('register', { ...f.config, productionEnabled: false }, env, run), /activation/);
  const reader = maintenanceAwsAdapter('capture', f.config, env, run);
  assert.deepEqual(await reader.list(), ['index.html']); await assert.rejects(reader.put('pulse/index.html', Buffer.from('x'), {}), /Read-only/);
  const register = maintenanceAwsAdapter('register', f.config, env, run), rollback = maintenanceAwsAdapter('rollback', f.config, env, run);
  await assert.rejects(register.put('pulse/latest/index.html', Buffer.from('x'), {}), /scope/);
  await assert.rejects(rollback.put('pulse/v1.0.0-beta.7/index.html', Buffer.from('x'), {}), /scope/);
  await assert.rejects(rollback.put('elsewhere/index.html', Buffer.from('x'), {}), /scope/);
  assert.ok(calls.every((args) => !args.includes('put-object') && !args.includes('delete-object')));
});
test('maintenance CLI verifies existing backups and rejects activation from a stale release without writing config', async (t) => {
  const f = await maintenanceFixture(t), out = join(f.root, 'proposal.json');
  assert.throws(() => outsideCheckout('scripts/backup'), /outside/);
  await assert.rejects(maintenanceMain(['capture', '--output', f.output]), /confirm-writers-stopped/);
  await assert.rejects(maintenanceMain(['rollback', '--snapshot', f.output, '--confirm-writers-stopped', 'false']), /must be true/);
  const before = readFileSync(new URL('../deployment.json', import.meta.url));
  const verified = await maintenanceMain(['verify', '--snapshot', f.output, '--digest', f.recovery.digest]);
  assert.equal(verified.verified, true);
  await assert.rejects(maintenanceMain(['prepare', '--snapshot', f.output, '--digest', f.recovery.digest, '--reviewer', 'synthetic', '--backup-saved', 'true', '--accept-downtime', 'true', '--confirm-writers-stopped', 'true', '--output', out]), /Saved snapshot does not preserve/);
  assert.equal(existsSync(out), false);
  assert.deepEqual(readFileSync(new URL('../deployment.json', import.meta.url)), before);
  await assert.rejects(maintenanceMain(['verify', '--snapshot', f.output, '--digest', '0'.repeat(64)]), /authentication/);
});


test('manual maintenance rollback uses the saved authenticated snapshot without purge credentials or freshness claims', async (t) => {
  const f = await maintenanceFixture(t);
  await f.put('index.html', Buffer.from('new homepage'));
  let probes = 0;
  const options = { recovery: f.recovery, config: f.config, mode: 'manual', env: {}, adapterFactory: () => f.adapter,
    publicCheck: () => { probes++; throw new Error('Not before owner flush'); }, fetcher: () => { throw new Error('No purge'); }, retryOptions: instant };
  const report = await rollbackMaintenance(options);
  assert.equal(report.storage.status, 'verified'); assert.equal(report.freshness.status, 'pending-owner-flush');
  assert.equal(report.publicReport, null); assert.equal(probes, 0);
  assert.equal((await f.adapter.read('pulse/index.html')).body.toString(), 'index.html');
  await assert.rejects(rollbackMaintenance({ ...options, mode: 'automatic', adapterFactory: () => { throw new Error('Must fail before storage'); } }), /purge authority/);
  await assert.rejects(rollbackMaintenance({ ...options, adapterFactory: () => { throw new Error('storage denied'); } }), /storage denied/);
  writeFileSync(join(f.recovery.root, 'objects/index.html'), 'tampered');
  await assert.rejects(rollbackMaintenance(options), /bytes mismatch/);
});
