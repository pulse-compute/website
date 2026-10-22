import test from 'node:test';
import { approvedCutover, approvedExact, approvedRetained } from './support/cutover.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { hash, json, object, cache, verifyArtifact, safePath, files, exactObject } from '../scripts/artifact.mjs';
import { deliver, filesystemAdapter, productionGuard, awsOptions, awsAdapter, verifyNpm, verifyReleaseTag, verifyPublic, cdn, preparePurge, productionSourceGate, responsePolicyGate, exactProof } from '../scripts/delivery.mjs';
import { validateRun, validateArtifact, selectArtifact, verifyBinding } from '../scripts/github-artifact.mjs';
const sha = 'a'.repeat(40), sourceSha = 'b'.repeat(40), digest = 'c'.repeat(64);
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'web05-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  const artifact = join(root, 'artifact'); mkdirSync(artifact);
  const put = (path, body) => { mkdirSync(dirname(join(artifact, path)), { recursive: true }); writeFileSync(join(artifact, path), body); };
  const lock = { schemaVersion: 'pulse.website-source.v1', repository: 'pulse-compute/pulse', commit: sourceSha, tag: 'v1.2.3', releaseVersion: '1.2.3' };
  const release = { releaseVersion: '1.2.3', documentation: { origin: 'https://pulsecompute.io', basePath: '/' }, publication: { registry: 'https://registry.npmjs.org' }, packages: [{ name: '@pulse-compute/cli', version: '1.2.3' }] };
  put('source-lock.json', json(lock)); put('release-manifest.json', json(release));
  put('import-manifest.json', json({ commit: sourceSha, tree: sha, resolvedTag: sourceSha, mode: 'published', lockSha256: hash(json(lock)), manifest: { sha256: hash(json(release)) } }));
  put('response-policy.json', json({ contentSecurityPolicy: "default-src 'self'", demoContentSecurityPolicy: "default-src 'self'; frame-ancestors 'self'" }));
  put('package-facts.json', json([{ name: '@pulse-compute/cli', version: '1.2.3', dependencies: {}, optionalDependencies: {}, peerDependencies: {} }]));
  const paths = ['index.html', 'favicon.svg', '_astro/index.abcdef.css', 'demos/arc-report-123456789abc.html', 'latest/index.html', 'latest/getting-started/index.html', '404.html', 'versions.json', 'website-manifest.json', 'pagefind/pagefind.js'];
  for (const path of paths) put('site/' + path, path);
  const evidence = ['source-lock.json', 'import-manifest.json', 'release-manifest.json', 'response-policy.json', 'package-facts.json'].map((path) => ({ path, sha256: hash(readFileSync(join(artifact, path))) }));
  const manifest = { schemaVersion: 'pulse.website-artifact.v1', website: { repository: 'pulse-compute/website', commit: sha, tree: sha }, source: { ...lock, tree: sha }, production: true,
    build: { runId: 42, attempt: 1, event: 'push' }, evidence, objects: paths.sort().map((path) => object(path, readFileSync(join(artifact, 'site', path)))) };
  put('artifact.json', json(manifest));
  const config = { schemaVersion: 'pulse.website-deployment.v1', repository: 'pulse-compute/website', origin: 'https://pulsecompute.io', basePath: '/', objectPrefix: 'pulse', environment: 'website-production', checksWorkflow: '.github/workflows/checks.yml', productionEnabled: false, activeWriter: 'pulse-compute/pulse', productionSource: lock, exactReleases: {} };
  const adapter = filesystemAdapter(join(root, 'store')), candidate = verifyArtifact(artifact);
  const exactObjects = ['index.html', 'getting-started/index.html', 'reference/cli/index.html', 'release-manifest.json', 'site-version-manifest.json'].map((file) => {
    const path = `v1.2.3/${file}`, bytes = Buffer.from(path); return { path, bytes: bytes.length, sha256: hash(bytes), contentType: file.endsWith('.json') ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8', cacheControl: cache.immutable };
  });
  const proofBody = json({ schemaVersion: 'pulse.website-exact.v1', releaseVersion: '1.2.3', sourceCommit: sourceSha, objects: exactObjects });
  config.exactReleases['1.2.3'] = { sourceCommit: sourceSha, receiptPath: 'deployments/exact/v1.2.3.json', receiptSha256: hash(proofBody) };
  const seed = async () => {
    for (const entry of exactObjects) await adapter.put('pulse/' + entry.path, Buffer.from(entry.path), entry);
    await adapter.put('pulse/deployments/exact/v1.2.3.json', proofBody, { contentType: 'application/json; charset=utf-8', cacheControl: cache.immutable, sha256: hash(proofBody) });
  };
  const npm = async (checked) => ({ artifactSha256: checked.digest, sourceCommit: sourceSha });
  return { root, artifact, candidate, config, adapter, seed, npm, tag: async () => ({ tag: lock.tag, commit: sourceSha }), put, exactObjects };
}
const instant = { attempts: 1, delayMs: 0 };
test('owner-attested docs delivery requires real origin receipt before any writes and never writes exact trees', async (t) => {
  const f = fixture(t), production = JSON.parse(readFileSync(new URL('../deployment.json', import.meta.url)));
  f.config.cutover = { ...production.cutover, sourceCommit: sourceSha };
  let writes = 0;
  const adapter = { read: f.adapter.read, put: async (key, body, entry) => {
    assert.ok(!key.startsWith('pulse/v1.2.3/') && !key.startsWith('pulse/deployments/v'));
    writes++; return f.adapter.put(key, body, entry);
  } };
  await assert.rejects(deliver({ ...f, adapter, phase: 'docs', mode: 'manual', retryOptions: instant }), /receipt required/);
  assert.equal(writes, 0);
  await f.seed();
  const objects = f.exactObjects.map(({ path, bytes, sha256 }) => ({ relativePath: path, bytes, sha256 })).sort((a,b) => a.relativePath.localeCompare(b.relativePath));
  const receipt = { schemaVersion: 'pulse.documentation-deployment-receipt.v1', releaseVersion: '1.2.3', releaseTag: 'v1.2.3',
    source: { commit: sourceSha, ref: 'refs/tags/v1.2.3' }, objectPrefix: 'pulse', exactVersionRoot: 'v1.2.3',
    exactVersionObjectCount: objects.length, exactVersionTreeSha256: hash(Buffer.from(objects.map(e => `${e.sha256}  ${e.relativePath}\n`).join(''))), objects };
  await f.adapter.put('pulse/deployments/v1.2.3.json', json(receipt), { contentType: 'application/json; charset=utf-8', cacheControl: cache.immutable });
  const report = await deliver({ ...f, adapter, phase: 'docs', mode: 'manual', retryOptions: instant });
  assert.ok(writes > 0); assert.equal(report.storage.status, 'verified'); assert.equal(report.freshness.status, 'pending-owner-flush');
});
test('artifact inventory rejects changed bytes, metadata, extras, traversal and symlinks', (t) => {
  const f = fixture(t); assert.equal(verifyArtifact(f.artifact).manifest.objects.length, 10);
  f.put('site/index.html', 'changed'); assert.throws(() => verifyArtifact(f.artifact), /bytes\/metadata/);
  f.put('site/index.html', 'index.html'); f.put('extra', 'extra'); assert.throws(() => verifyArtifact(f.artifact), /unsealed/); rmSync(join(f.artifact, 'extra'));
  symlinkSync(join(f.artifact, 'site/index.html'), join(f.artifact, 'link')); assert.throws(() => verifyArtifact(f.artifact), /Symlink/); rmSync(join(f.artifact, 'link'));
  const changed = structuredClone(f.candidate.manifest); changed.objects[0].cacheControl = 'private'; f.put('artifact.json', json(changed)); assert.throws(() => verifyArtifact(f.artifact), /metadata/);
  for (const path of ['../secret', '/secret', 'latest/../index.html', 'latest//index.html', 'latest/a\\b', 'latest/%2e%2e']) assert.throws(() => safePath(path));
});
test('landing is independent of npm/docs and preserves unrelated/exact/legacy objects', async (t) => {
  const f = fixture(t); await f.seed(); await f.adapter.put('pulse/legacy', Buffer.from('retained'), { contentType: 'x', cacheControl: 'x' });
  const writes = []; const adapter = { read: f.adapter.read, put: async (...args) => { writes.push(args[0]); return f.adapter.put(...args); } };
  await deliver({ ...f, phase: 'landing', adapter, npm: () => { throw new Error('must not run'); }, retryOptions: instant });
  assert.equal(writes.filter((key) => !key.includes('/deployments/')).at(-1), 'pulse/index.html');
  assert.ok(writes.every((key) => !/\/latest\/|\/pagefind\/|\/v1/.test(key)));
  assert.equal((await adapter.read('pulse/legacy')).body.toString(), 'retained');
  assert.equal((await adapter.read('pulse/v1.2.3/index.html')).body.toString(), 'v1.2.3/index.html');
  const count = writes.length; await deliver({ ...f, phase: 'landing', adapter, retryOptions: instant }); assert.equal(writes.length, count);
});
test('immutable metadata or byte collision fails before any mutable write', async (t) => {
  const f = fixture(t), path = '_astro/index.abcdef.css';
  await f.adapter.put('pulse/' + path, Buffer.from(path), { ...object(path, Buffer.from(path)), cacheControl: 'private' });
  let writes = 0;
  await assert.rejects(deliver({ ...f, phase: 'landing', adapter: { read: f.adapter.read, put: async () => writes++ }, retryOptions: instant }), /Immutable collision/);
  assert.equal(writes, 0);
  await f.adapter.put('pulse/' + path, Buffer.from('bad'), object(path, Buffer.from(path)));
  await assert.rejects(deliver({ ...f, phase: 'landing', retryOptions: instant }), /Immutable collision/);
});
test('docs requires preserved exact bytes, source and npm binding before writes', async (t) => {
  const f = fixture(t); let writes = 0;
  const adapter = { read: f.adapter.read, put: async (...args) => { writes++; return f.adapter.put(...args); } };
  await assert.rejects(deliver({ ...f, adapter, phase: 'docs', retryOptions: instant }), /preservation receipt/); assert.equal(writes, 0);
  await f.seed(); await assert.rejects(deliver({ ...f, adapter, phase: 'docs', npm: async () => { throw new Error('unpublished'); }, retryOptions: instant }), /unpublished/); assert.equal(writes, 0);
  await assert.rejects(deliver({ ...f, adapter, phase: 'docs', npm: async () => ({ artifactSha256: digest }), retryOptions: instant }), /binding/); assert.equal(writes, 0);
  await f.adapter.put('pulse/v1.2.3/index.html', Buffer.from('changed'), f.exactObjects[0]);
  await assert.rejects(deliver({ ...f, adapter, phase: 'docs', retryOptions: instant }), /Published exact/); assert.equal(writes, 0);
});
test('interrupted mutable publication resumes with index last and keeps readiness separate', async (t) => {
  const f = fixture(t); await f.seed(); let interrupted = true; const events = [];
  const adapter = { read: f.adapter.read, put: async (...args) => { events.push(args[0]); if (interrupted && args[0] === 'pulse/versions.json') throw new Error('interruption'); return f.adapter.put(...args); } };
  await assert.rejects(deliver({ ...f, adapter, phase: 'docs', retryOptions: instant }), /interruption/);
  assert.equal(await f.adapter.read('pulse/latest/index.html'), null); interrupted = false;
  await deliver({ ...f, adapter, phase: 'docs', retryOptions: instant, purge: async () => events.push('purge'), publicCheck: async () => events.push('public') });
  assert.equal(events.filter((key) => key.startsWith('pulse/') && !key.includes('deployments/')).at(-1), 'pulse/latest/index.html');
  assert.equal(events.at(-1), 'purge'); assert.ok(!events.includes('public')); assert.equal(await f.adapter.read('pulse/index.html'), null);
  assert.ok(await f.adapter.read('pulse/favicon.svg'), 'docs owns the favicon it references even before a landing update');
});
test('purge errors still fail while upload does not run live readiness checks', async (t) => {
  const f = fixture(t); let probes = 0;
  const publicCheck = async () => { probes++; throw new Error('stale CDN'); };
  await assert.rejects(deliver({ ...f, phase: 'landing', retryOptions: instant, purge: async () => { throw new Error('purge failed'); }, publicCheck }), /purge failed/);
  const report = await deliver({ ...f, phase: 'landing', retryOptions: instant, purge: async () => {}, publicCheck });
  assert.equal(report.storage.status, 'verified'); assert.equal(report.readiness.status, 'pending');
  assert.equal(report.freshness.status, 'pending-readiness-check'); assert.equal(probes, 0);
  await assert.rejects(deliver({ ...f, phase: 'landing', verifyOnly: true, retryOptions: instant, publicCheck }), error => {
    assert.equal(error.deliveryReport.storage.status, 'verified'); assert.equal(error.deliveryReport.readiness.status, 'failed'); return /stale CDN/.test(error.message);
  });
});
test('rollback reapplies retained mutable bytes without deleting new immutable or exact objects', async (t) => {
  const f = fixture(t); await f.seed(); await deliver({ ...f, phase: 'landing', retryOptions: instant });
  await f.adapter.put('pulse/index.html', Buffer.from('new landing'), object('index.html', Buffer.from('new landing')));
  await f.adapter.put('pulse/_astro/new.123.css', Buffer.from('new'), object('_astro/new.123.css', Buffer.from('new')));
  await deliver({ ...f, phase: 'landing', retryOptions: instant });
  assert.equal((await f.adapter.read('pulse/index.html')).body.toString(), 'index.html'); assert.ok(await f.adapter.read('pulse/_astro/new.123.css')); assert.ok(await f.adapter.read('pulse/v1.2.3/index.html'));
});
test('production guard and named AWS credentials ignore ambient roles, profiles and endpoints', (t) => {
  const f = fixture(t); assert.throws(() => productionGuard(f.config), /disabled/);
  const env = { GITHUB_REPOSITORY: 'pulse-compute/website', GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_WORKFLOW_REF: 'pulse-compute/website/.github/workflows/website-deploy.yml@refs/heads/main', PULSE_DEPLOYMENT_ENVIRONMENT: 'website-production',
    FASTLY_OBJECT_STORAGE_BUCKET: 'pulse-docs', FASTLY_OBJECT_STORAGE_REGION: 'us-east-1', FASTLY_OBJECT_STORAGE_ENDPOINT: 'https://us-east-1.object.fastlystorage.app', FASTLY_OBJECT_STORAGE_ACCESS_KEY_ID: 'named', FASTLY_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'named-secret', AWS_SESSION_TOKEN: 'wrong', AWS_PROFILE: 'wrong', AWS_ENDPOINT_URL: 'https://wrong.invalid', AWS_ROLE_ARN: 'wrong' };
  const config = { ...f.config, productionEnabled: true, activeWriter: f.config.repository, cutover: approvedCutover(), exactReleases: approvedExact(), retainedArtifacts: approvedRetained(), recoveryApprovals: { ['c'.repeat(64)]: 'protected-storage-capture' } }; productionGuard(config, env);
  assert.throws(() => productionGuard(config, { ...env, GITHUB_REF: 'refs/pull/1/merge' }), /context/);
  const options = awsOptions(env); assert.equal(options.env.AWS_ACCESS_KEY_ID, 'named'); assert.equal(options.env.AWS_SESSION_TOKEN, undefined); assert.equal(options.env.AWS_PROFILE, undefined); assert.equal(options.env.AWS_ENDPOINT_URL, undefined); assert.equal(options.env.AWS_ROLE_ARN, undefined);
  assert.throws(() => awsOptions({ ...env, FASTLY_OBJECT_STORAGE_ENDPOINT: 'https://evil.invalid' }), /endpoint/);
  const commands = []; const adapter = awsAdapter(config, env, (_, args) => { commands.push(args); return 'aws-cli/2.0'; });
  return assert.rejects(adapter.read('other/index.html'), /scoped/).then(() => assert.deepEqual(commands, [['--version']]));
});
const run = { id: 42, run_attempt: 1, head_sha: sha, head_branch: 'main', event: 'push', path: '.github/workflows/checks.yml', status: 'completed', conclusion: 'success', repository: { full_name: 'pulse-compute/website' }, head_repository: { full_name: 'pulse-compute/website' } };
const artifactMeta = { id: 99, name: `website-${sha}-42-1`, expired: false, expires_at: '2099-01-01T00:00:00Z', digest: 'sha256:' + digest, workflow_run: { id: 42, head_sha: sha, head_branch: 'main' } };
test('artifact selection rejects PR, fork, wrong workflow, rerun, expired and ambiguous artifacts', async (t) => {
  for (const changed of [{ event: 'pull_request' }, { head_branch: 'feature' }, { path: 'other.yml' }, { conclusion: 'failure' }, { head_repository: { full_name: 'fork/website' } }]) assert.throws(() => validateRun({ ...run, ...changed }, sha));
  for (const changed of [{ expired: true }, { name: `website-${sha}-42-2` }, { digest: null }, { expires_at: '2000-01-01' }, { workflow_run: { id: 9 } }]) assert.throws(() => validateArtifact({ ...artifactMeta, ...changed }, run));
  const api = async (path) => path.includes('/runs?') ? { workflow_runs: [run] } : { artifacts: [artifactMeta] };
  const binding = await selectArtifact(sha, api), f = fixture(t); binding.candidateDigest = f.candidate.digest;
  await verifyBinding(binding, f.candidate, null, async (path) => path.includes('/actions/runs/') ? run : artifactMeta);
  await assert.rejects(verifyBinding(binding, f.candidate, null, async (path) => path.includes('/actions/runs/') ? { ...run, run_attempt: 2 } : artifactMeta), /attempt/);
  await assert.rejects(selectArtifact(sha, async (path) => path.includes('/runs?') ? { workflow_runs: [run] } : { artifacts: [artifactMeta, artifactMeta] }), /Ambiguous/);
});
test('npm gate verifies exact registry identity, source dependencies and real tarball checksums; does not follow latest', async (t) => {
  const f = fixture(t), body = Buffer.from('retained published tarball'), metadata = { name: '@pulse-compute/cli', version: '1.2.3', gitHead: sourceSha,
    dist: { tarball: 'https://registry.npmjs.org/cli/-/cli-1.2.3.tgz', integrity: 'sha512-' + createHash('sha512').update(body).digest('base64'), shasum: createHash('sha1').update(body).digest('hex') } };
  const urls = [], fetcher = async (url) => { urls.push(url); return String(url).endsWith('.tgz') ? new Response(body) : Response.json(metadata); };
  assert.equal((await verifyNpm(f.candidate, fetcher)).packages.length, 1); assert.ok(urls.every((url) => !url.includes('latest')));
  metadata.version = '1.2.4'; await assert.rejects(verifyNpm(f.candidate, fetcher), /identity/); metadata.version = '1.2.3';
  metadata.dependencies = { '@pulse-compute/cli': '^1.2.3' }; await assert.rejects(verifyNpm(f.candidate, fetcher), /dependency/); delete metadata.dependencies;
  metadata.dist.shasum = '0'.repeat(40); await assert.rejects(verifyNpm(f.candidate, fetcher), /checksum/);
});
test('public probes require real CDN, exact bytes/content type/cache, CLI HEAD and 404 behavior', async (t) => {
  const f = fixture(t); await f.seed(); const exact = await exactProof(f.candidate, f.config, f.adapter); const requests = [];
  let wrong = false;
  const fetcher = async (url, options) => {
    requests.push([url, options.method]); let path = new URL(url).pathname.slice(1); if (!path || path.endsWith('/')) path += 'index.html';
    const unknown = path.includes('web05-unknown') || path.includes('v0.0.0'); if (unknown) path = '404.html';
    const entry = f.candidate.manifest.objects.find((entry) => entry.path === path) || exact.objects.find((entry) => entry.path === path);
    return new Response(options.method === 'HEAD' ? null : Buffer.from(wrong ? 'stale' : path), { status: unknown ? 404 : 200,
      headers: { 'x-served-by': 'cache-test', 'content-type': entry.contentType, 'cache-control': entry.cacheControl, 'content-length': String(entry.bytes) } });
  };
  await verifyPublic(f.candidate, f.config, 'docs', fetcher, instant, exact); assert.ok(requests.some(([url, method]) => method === 'HEAD' && url.includes('/reference/cli/'))); assert.ok(requests.some(([url]) => url.includes('/v0.0.0')));
  wrong = true; await assert.rejects(verifyPublic(f.candidate, f.config, 'landing', fetcher, instant), /bytes/);
  await assert.rejects(verifyPublic(f.candidate, f.config, 'landing', async () => new Response('index.html', { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': cache.mutable } }), instant), /metadata/);
});
test('CDN purge requires explicit service/token and successful status', async (t) => {
  const { config } = fixture(t);
  assert.throws(() => cdn(config, {}), /authority/); let method;
  const purge = cdn(config, { FASTLY_DOCUMENTATION_SERVICE_ID: 'service12345', FASTLY_DOCUMENTATION_PURGE_TOKEN: 'named' }, async (url, options) => { method = options.method; assert.ok(url.endsWith('/service/service12345/purge_all')); return Response.json({ status: 'error' }); });
  await assert.rejects(purge(), /return ok/); assert.equal(method, 'POST');
});

test('separate readiness checks active CSP against the retained artifact policy', async (t) => {
  const f = fixture(t);
  await responsePolicyGate(f.candidate, f.config, async () => new Response(null, { headers: { 'x-served-by': 'cache-test', 'content-security-policy': "default-src 'self'; script-src 'self'; frame-ancestors 'self'" } }));
  await assert.rejects(responsePolicyGate(f.candidate, f.config, async () => new Response(null, { headers: { 'x-served-by': 'cache-test', 'content-security-policy': "default-src 'none'" } })), /CSP lacks/);
  await assert.rejects(responsePolicyGate(f.candidate, f.config, async () => new Response(null)), /missing/);
});

test('CSP mismatch cannot block verified uploads but fails separate readiness with URL and token', async (t) => {
  const f = fixture(t); await f.seed(); let probes = 0;
  const publicCheck = async () => responsePolicyGate(f.candidate, f.config, async () => {
    probes++;
    return new Response(null, { headers: { 'x-served-by': 'cache-test', 'content-security-policy': "default-src 'none'" } });
  }, 'docs');
  const report = await deliver({ ...f, phase: 'docs', mode: 'manual', publicCheck, retryOptions: instant });
  assert.equal(probes, 0); assert.equal(report.storage.status, 'verified'); assert.equal(report.readiness.status, 'pending');
  assert.ok(await f.adapter.read('pulse/latest/index.html'));
  await assert.rejects(deliver({ ...f, phase: 'docs', verifyOnly: true, publicCheck, retryOptions: instant }), error => {
    assert.match(error.message, /default-src 'self'; URL: https:\/\/pulsecompute\.io\/latest\//);
    assert.equal(error.deliveryReport.storage.status, 'verified');
    assert.equal(error.deliveryReport.readiness.error, error.message); return true;
  });
  await assert.rejects(deliver({ ...f, phase: 'landing', mode: 'manual', publicCheck,
    adapter: { read: async () => null, put: async () => { throw new Error('S3 upload denied'); } }, retryOptions: instant }), /S3 upload denied/);
});

test('docs readiness checks docs routes only; landing includes the embedded report and rejects redirects', async (t) => {
  const f = fixture(t), urls = [];
  const serve = async url => { urls.push(url); return new Response(null, { headers: {
    'x-served-by': 'cache-test', 'content-security-policy': "default-src 'self'; frame-ancestors 'self'" } }); };
  await responsePolicyGate(f.candidate, f.config, serve, 'docs');
  assert.deepEqual(urls, ['https://pulsecompute.io/latest/', 'https://pulsecompute.io/latest/getting-started/']);
  urls.length = 0;
  await responsePolicyGate(f.candidate, f.config, serve, 'landing');
  assert.deepEqual(urls, ['https://pulsecompute.io/', 'https://pulsecompute.io/demos/arc-report-123456789abc.html']);
  await assert.rejects(responsePolicyGate(f.candidate, f.config, async () => new Response(null, { status: 308 }), 'docs'), /HTTP 308.*https:\/\/pulsecompute.io\/latest/);
});

test('inventory sorts full paths when a source asset and page share a stem', (t) => {
  const f = fixture(t); f.put('site/latest/policy.json', 'asset'); f.put('site/latest/policy/index.html', 'page');
  const inventory = files(f.artifact); assert.deepEqual(inventory, [...inventory].sort());
  assert.ok(inventory.indexOf('site/latest/policy.json') < inventory.indexOf('site/latest/policy/index.html'));
});

test('docs rechecks lightweight/annotated Pulse tags and rejects moved, deleted or cyclic tags', async (t) => {
  const f = fixture(t);
  assert.equal((await verifyReleaseTag(f.candidate, async () => Response.json({ object: { type: 'commit', sha: sourceSha } }))).commit, sourceSha);
  assert.equal((await verifyReleaseTag(f.candidate, async (url) => Response.json({ object: url.includes('/ref/') ? { type: 'tag', sha } : { type: 'commit', sha: sourceSha } }))).commit, sourceSha);
  await assert.rejects(verifyReleaseTag(f.candidate, async () => Response.json({ object: { type: 'commit', sha } })), /no longer resolves/);
  await assert.rejects(verifyReleaseTag(f.candidate, async () => new Response(null, { status: 404 })), /HTTP 404/);
  await assert.rejects(verifyReleaseTag(f.candidate, async () => Response.json({ object: { type: 'tag', sha } })), /annotated/);
  await f.seed(); let writes = 0;
  await assert.rejects(deliver({ ...f, phase: 'docs', tag: async () => { throw new Error('tag moved'); }, adapter: { read: f.adapter.read, put: async () => writes++ }, retryOptions: instant }), /tag moved/);
  assert.equal(writes, 0);
});

test('response-policy gate rejects duplicate/combined policies and widened frame authority', async (t) => {
  const f = fixture(t);
  const serve = (policy) => async () => new Response(null, { headers: { 'x-served-by': 'cache-test', 'content-security-policy': policy } });
  await assert.rejects(responsePolicyGate(f.candidate, f.config, serve("default-src 'none'; default-src 'self'; frame-ancestors 'self'")), /Duplicate/);
  await assert.rejects(responsePolicyGate(f.candidate, f.config, serve("default-src 'self', default-src 'self'")), /combined/);
  await assert.rejects(responsePolicyGate(f.candidate, f.config, serve("default-src 'self'; frame-ancestors 'self' https:")), /broadens/);
});

test('manual purge needs no CDN authority and records pending freshness only after verified writes', async (t) => {
  const f = fixture(t);
  let calls = 0;
  const purge = preparePurge(f.config, 'manual', {}, () => { calls++; throw new Error('No CDN request allowed'); });
  assert.equal(purge, null);
  const report = await deliver({ ...f, phase: 'landing', mode: 'manual', purge, publicCheck: () => { calls++; throw new Error('No freshness claim before owner flush'); }, retryOptions: instant });
  assert.equal(report.storage.status, 'verified');
  assert.equal(report.purge.status, 'pending-owner-flush');
  assert.equal(report.freshness.status, 'pending-owner-flush');
  assert.equal(report.publicReport, null); assert.equal(calls, 0);
  assert.equal((await f.adapter.read('pulse/index.html')).body.toString(), 'index.html');
  assert.throws(() => preparePurge(f.config, 'automatic', {}), /authority/);
  assert.throws(() => preparePurge(f.config, 'typo', {}), /Purge mode/);
  await assert.rejects(deliver({ ...f, phase: 'landing', mode: 'manual', adapter: { read: async () => { throw new Error('storage denied'); }, put: async () => { calls++; } }, retryOptions: instant }), /storage denied/);
  assert.equal(calls, 0);
});
test('manual publication still rejects corrupt artifacts and immutable collisions', async (t) => {
  const f = fixture(t), path = '_astro/index.abcdef.css';
  await f.adapter.put('pulse/' + path, Buffer.from('collision'), object(path, Buffer.from(path)));
  await assert.rejects(deliver({ ...f, phase: 'landing', mode: 'manual', retryOptions: instant }), /Immutable collision/);
  assert.equal(await f.adapter.read('pulse/index.html'), null);
  f.put('site/index.html', 'tampered');
  await assert.rejects(deliver({ ...f, phase: 'landing', mode: 'manual', retryOptions: instant }), /bytes\/metadata/);
});
test('verification after manual flush reads identical storage and public bytes without upload or purge', async (t) => {
  const f = fixture(t); await f.seed();
  await deliver({ ...f, phase: 'docs', mode: 'manual', retryOptions: instant });
  const adapter = { read: f.adapter.read, put: () => { throw new Error('No writes during verification'); } };
  const options = { ...f, adapter, phase: 'docs', verifyOnly: true, mode: 'manual', purge: () => { throw new Error('No purge during verification'); }, retryOptions: instant };
  await assert.rejects(deliver({ ...options, publicCheck: async () => { throw new Error('stale cache'); } }), (error) => {
    assert.equal(error.deliveryReport.storage.status, 'verified'); assert.equal(error.deliveryReport.freshness.status, 'failed'); return /stale cache/.test(error.message);
  });
  const report = await deliver({ ...options, publicCheck: async () => ({ checked: 7 }) });
  assert.equal(report.storage.status, 'verified'); assert.equal(report.freshness.status, 'verified'); assert.equal(report.purge.status, 'not-requested');
  assert.equal(report.publicReport.checked, 7);
  await f.adapter.put('pulse/latest/index.html', Buffer.from('different'), object('latest/index.html', Buffer.from('different')));
  await assert.rejects(deliver({ ...options, publicCheck: async () => ({ checked: 7 }) }), /Stored delivery differs/);
});
test('automatic purge failures retain verified storage evidence and remain errors', async (t) => {
  const f = fixture(t);
  const purge = preparePurge(f.config, 'automatic', { FASTLY_DOCUMENTATION_SERVICE_ID: 'service12345', FASTLY_DOCUMENTATION_PURGE_TOKEN: 'synthetic' }, async () => new Response('denied', { status: 403 }));
  await assert.rejects(deliver({ ...f, phase: 'landing', purge, retryOptions: instant }), (error) => {
    assert.match(error.message, /HTTP 403/); assert.equal(error.deliveryReport.storage.status, 'verified');
    assert.equal(error.deliveryReport.purge.status, 'failed'); assert.equal(error.deliveryReport.freshness.status, 'not-checked'); return true;
  });
});
test('forward publication rejects stale or absent production source before reads or writes in both phases', async (t) => {
  const f = fixture(t); let calls = 0;
  const production = JSON.parse(readFileSync(new URL('../deployment.json', import.meta.url)));
  assert.equal(production.productionEnabled, true);
  const lock = JSON.parse(readFileSync(new URL('../source-lock.json', import.meta.url)));
  assert.deepEqual(production.productionSource, { tag: lock.tag, commit: lock.commit, releaseVersion: lock.releaseVersion });
  productionSourceGate({ manifest: { source: production.productionSource } }, production);
  assert.throws(() => productionSourceGate({ manifest: { source: { commit: 'be650c7a98ce7f0602c737d9ea6c08e2a8fcc0eb', tag: 'v1.0.0-beta.7', releaseVersion: '1.0.0-beta.7' } } }, production), /Artifact source differs/);
  for (const phase of ['landing', 'docs']) for (const source of [undefined, { ...f.config.productionSource, commit: '0'.repeat(40) }]) {
    await assert.rejects(deliver({ ...f, config: { ...f.config, productionSource: source }, phase, mode: 'manual', adapter: { read: () => { calls++; }, put: () => { calls++; } } }), /production source/);
  }
  assert.equal(calls, 0);
});

function firstFixture(t) {
  const f = fixture(t), production = JSON.parse(readFileSync(new URL('../deployment.json', import.meta.url)));
  f.config.cutover = { ...production.cutover, sourceCommit: sourceSha };
  const paths = ['index.html', 'getting-started/index.html', 'reference/cli/index.html', 'release-manifest.json', 'site-version-manifest.json', 'pagefind/pagefind.js', 'favicon.svg'];
  const manifest = structuredClone(f.candidate.manifest);
  manifest.exactObjects = paths.map(p => `v1.2.3/${p}`).sort().map(path => {
    f.put('exact/' + path, path); return exactObject(path, Buffer.from(path), 'v1.2.3');
  });
  f.put('artifact.json', json(manifest)); f.candidate = verifyArtifact(f.artifact);
  return f;
}
test('first publication seals exact objects and new receipt before moving docs; retry and verification are read-only', async t => {
  const f = firstFixture(t), writes = [];
  const adapter = { ...f.adapter, put: async (...args) => { writes.push(args[0]); return f.adapter.put(...args); } };
  const options = { ...f, adapter, phase: 'docs', mode: 'manual', retryOptions: instant };
  await assert.rejects(deliver({ ...options, verifyOnly: true, publicCheck: async () => ({}) }), /verification cannot write/);
  assert.equal(writes.length, 0);
  const report = await deliver(options); assert.equal(report.storage.status, 'verified');
  assert.equal(await f.adapter.read('pulse/deployments/v1.2.3.json'), null, 'no historical receipt fabricated');
  const receipt = JSON.parse((await f.adapter.read('pulse/deployments/website-exact/v1.2.3.json')).body);
  assert.equal(receipt.schemaVersion, 'pulse.website-first-publication.v1');
  assert.equal(receipt.artifactSha256, f.candidate.digest);
  assert.ok(writes.indexOf('pulse/deployments/website-exact/v1.2.3.json') < writes.indexOf('pulse/latest/index.html'));
  const count = writes.length; await deliver(options); assert.equal(writes.length, count);
  await deliver({ ...options, verifyOnly: true, publicCheck: async () => ({ checked: 1 }) }); assert.equal(writes.length, count);
  // A newer theme can update latest without altering an already published tree.
  const m = structuredClone(f.candidate.manifest), entry = m.exactObjects[0];
  f.put('exact/' + entry.path, 'new theme'); Object.assign(entry, exactObject(entry.path, Buffer.from('new theme'), 'v1.2.3'));
  f.put('artifact.json', json(m)); await deliver(options);
  assert.equal((await adapter.read('pulse/' + entry.path)).body.toString(), entry.path);
});
test('unreceipted exact byte/metadata conflicts and extra keys fail before all writes', async t => {
  for (const kind of ['bytes', 'contentType', 'cacheControl', 'extra']) {
    const f = firstFixture(t), e = f.candidate.manifest.exactObjects[0]; let writes = 0;
    await f.adapter.put('pulse/' + (kind === 'extra' ? 'v1.2.3/unknown.html' : e.path), Buffer.from(kind === 'bytes' ? 'conflict' : e.path),
      { ...e, ...(kind === 'contentType' ? { contentType: 'text/plain' } : kind === 'cacheControl' ? { cacheControl: 'private' } : {}) });
    await assert.rejects(deliver({ ...f, phase: 'docs', mode: 'manual', retryOptions: instant,
      adapter: { ...f.adapter, put: async () => writes++ } }), /Immutable exact collision|outside candidate/);
    assert.equal(writes, 0);
  }
});
test('interrupted first publication resumes identical bytes; npm/tag/list failures never write', async t => {
  const f = firstFixture(t); let fail = true; const writes = [];
  const adapter = { ...f.adapter, put: async (...args) => {
    if (fail && args[0].endsWith('reference/cli/index.html')) throw new Error('interrupted exact');
    writes.push(args[0]); return f.adapter.put(...args);
  } };
  const options = { ...f, adapter, phase: 'docs', mode: 'manual', retryOptions: instant };
  await assert.rejects(deliver({ ...options, npm: async () => { throw new Error('npm unavailable'); } }), /npm unavailable/);
  await assert.rejects(deliver({ ...options, tag: async () => { throw new Error('tag unavailable'); } }), /tag unavailable/);
  await assert.rejects(deliver({ ...options, adapter: { ...adapter, listExact: async () => { throw new Error('list denied'); } } }), /list denied/);
  assert.equal(writes.length, 0);
  await assert.rejects(deliver(options), /interrupted exact/);
  assert.equal(await adapter.read('pulse/deployments/website-exact/v1.2.3.json'), null);
  assert.equal(await adapter.read('pulse/latest/index.html'), null);
  fail = false; await deliver(options);
  assert.equal(new Set(writes).size, writes.length, 'identical partial objects are not overwritten');
  const e = f.candidate.manifest.exactObjects[0];
  await f.adapter.put('pulse/' + e.path, Buffer.from('corrupt published'), e);
  await assert.rejects(deliver(options), /Immutable exact collision/);
});

test('exact artifact verification rejects tampering, another version and missing snapshot dependencies', t => {
  const f = firstFixture(t), e = f.candidate.manifest.exactObjects[0];
  f.put('exact/' + e.path, 'tampered'); assert.throws(() => verifyArtifact(f.artifact), /Exact snapshot bytes/);
  f.put('exact/' + e.path, e.path);
  const m = structuredClone(f.candidate.manifest); m.exactObjects = m.exactObjects.filter(e => !e.path.endsWith('/pagefind/pagefind.js'));
  rmSync(join(f.artifact, 'exact/v1.2.3/pagefind/pagefind.js')); f.put('artifact.json', json(m));
  assert.throws(() => verifyArtifact(f.artifact), /Missing exact snapshot object/);
  assert.throws(() => exactObject('v9.9.9/index.html', Buffer.from('x'), 'v1.2.3'), /outside selected/);
});
test('first publication never replaces an existing preservation receipt with new provenance', async t => {
  const f = firstFixture(t); await f.seed(); let writes = 0;
  await assert.rejects(deliver({ ...f, phase: 'docs', mode: 'manual', retryOptions: instant,
    adapter: { ...f.adapter, put: async () => writes++ } }), /Existing preservation receipt/);
  assert.equal(writes, 0);
});

test('npm gate compares packed workspace dependencies in all sections and preserves strict registry checks', async t => {
  const f = fixture(t), c = structuredClone(f.candidate), name = '@pulse-compute/cli';
  const bytes = Buffer.from('published tarball');
  const metadata = { name, version: '1.2.3', gitHead: sourceSha, dist: {
    tarball: 'https://registry.npmjs.org/cli/-/cli-1.2.3.tgz',
    integrity: 'sha512-' + createHash('sha512').update(bytes).digest('base64'), shasum: createHash('sha1').update(bytes).digest('hex') } };
  const fetcher = async url => url.endsWith('.tgz') ? new Response(bytes) : Response.json(metadata);
  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    c.packageFacts[0][field] = { [name]: 'workspace:*', external: '^2.3.0' };
    metadata[field] = { external: '^2.3.0', [name]: '1.2.3' };
  }
  assert.equal((await verifyNpm(c, fetcher)).packages.length, 1);
  assert.equal(c.packageFacts[0].dependencies[name], 'workspace:*', 'sealed source facts stay unchanged');
  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const bad of ['workspace:*', '^1.2.3', '1.2.4']) {
      metadata[field][name] = bad; await assert.rejects(verifyNpm(c, fetcher), /published dependency facts mismatch/);
    }
    metadata[field][name] = '1.2.3'; metadata[field].external = '^2.4.0';
    await assert.rejects(verifyNpm(c, fetcher), /published dependency facts mismatch/);
    delete metadata[field].external; await assert.rejects(verifyNpm(c, fetcher), /published dependency facts mismatch/);
    metadata[field].external = '^2.3.0'; metadata[field].extra = '1.0.0';
    await assert.rejects(verifyNpm(c, fetcher), /published dependency facts mismatch/); delete metadata[field].extra;
    c.packageFacts[0][field].external = 'workspace:*';
    await assert.rejects(verifyNpm(c, fetcher), /outside release catalog/); c.packageFacts[0][field].external = '^2.3.0';
    c.packageFacts[0][field]['@pulse-compute/unlisted'] = 'workspace:*';
    await assert.rejects(verifyNpm(c, fetcher), /outside release catalog/); delete c.packageFacts[0][field]['@pulse-compute/unlisted'];
  }
  // The canonical Pulse packer pins workspace:^ and workspace:~ too; do not
  // apply general pnpm range expansion instead of this release contract.
  c.packageFacts[0].dependencies[name] = 'workspace:^';
  c.packageFacts[0].peerDependencies[name] = 'workspace:~';
  await verifyNpm(c, fetcher);
  metadata.gitHead = sha; await assert.rejects(verifyNpm(c, fetcher), /identity mismatch/); metadata.gitHead = sourceSha;
  metadata.dist.shasum = '0'.repeat(40); await assert.rejects(verifyNpm(c, fetcher), /checksum mismatch/);
});
test('npm failures precede exact inventory reads as well as writes', async t => {
  const f = firstFixture(t); let storageCalls = 0;
  await assert.rejects(deliver({ ...f, phase: 'docs', mode: 'manual', npm: async () => { throw new Error('registry mismatch'); },
    adapter: { read: async () => storageCalls++, put: async () => storageCalls++, listExact: async () => storageCalls++ } }), /registry mismatch/);
  assert.equal(storageCalls, 0);
});
