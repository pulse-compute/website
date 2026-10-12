import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { hash, json, safePath, files, cache, verifyArtifact, readJson } from './artifact.mjs';
import { matches, retry, validateConfig } from './delivery.mjs';
import { cutoverGate } from './cutover.mjs';
import { verifyBinding } from './github-artifact.mjs';
const digest = (value) => /^[a-f0-9]{64}$/.test(value || '');
const sorted = (value) => Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value;
const equal = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
export function responseHeaders(stored) {
  const headers = stored.headers || { ContentType: stored.contentType, CacheControl: stored.cacheControl, Metadata: {} };
  const allowed = ['ContentType', 'CacheControl', 'ContentEncoding', 'ContentLanguage', 'ContentDisposition', 'Expires', 'WebsiteRedirectLocation', 'Metadata'];
  if (Object.keys(headers).some((key) => !allowed.includes(key)) || !headers.ContentType || !headers.CacheControl
      || Object.entries(headers).some(([key, value]) => key === 'Metadata' ? !value || typeof value !== 'object' || Array.isArray(value)
        || Object.entries(value).some(([name, item]) => !/^[a-z0-9_-]+$/.test(name) || typeof item !== 'string' || /[\r\n\0]/.test(item))
        : typeof value !== 'string' || /[\r\n\0]/.test(value))) throw new Error('Invalid captured response metadata');
  return headers;
}
function entry(path, stored) {
  const headers = responseHeaders(stored);
  return { path: safePath(path), bytes: stored.body.length, sha256: hash(stored.body), contentType: headers.ContentType, cacheControl: headers.CacheControl, headers };
}
const identical = (stored, expected) => matches(stored, expected) && equal(responseHeaders(stored), expected.headers);
const putFile = (root, path, body) => { mkdirSync(dirname(join(root, safePath(path))), { recursive: true }); writeFileSync(join(root, path), body); };
function fresh(root) { if (existsSync(root)) throw new Error('Recovery output already exists'); mkdirSync(root, { recursive: true }); }
function required(entries, path) { const found = entries.find((item) => item.path === path); if (!found) throw new Error(`Missing recovery object: ${path}`); return found; }
export function validateSnapshot(root, manifest, plan) {
  if (manifest.kind !== 'published-prefix' || manifest.sourcePrefix !== 'pulse' || !['protected-storage-capture', 'operator-storage-capture', 'filesystem-simulation'].includes(manifest.provenance)
      || !plan || plan.schemaVersion !== 'pulse.website-recovery-plan.v1' || manifest.planSha256 !== hash(json(plan))) throw new Error('Invalid snapshot provenance/plan');
  const get = (path) => readFileSync(join(root, 'objects', required(manifest.objects, path).path));
  for (const path of ['index.html', '404.html', 'latest/index.html', 'latest/getting-started/index.html', 'versions.json', 'site-manifest.json', 'public-site-manifest.json']) required(manifest.objects, path);
  const version = plan.releaseVersion, prefix = `v${version}/`, receipt = JSON.parse(get(`deployments/v${version}.json`));
  const exact = manifest.objects.filter((item) => item.path.startsWith(prefix));
  const legacy = exact.map(({ path, bytes, sha256 }) => ({ relativePath: path, bytes, sha256 })).sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  if (receipt.schemaVersion !== 'pulse.documentation-deployment-receipt.v1' || receipt.releaseVersion !== version || receipt.releaseTag !== `v${version}`
      || receipt.source?.commit !== plan.sourceCommit || ![`v${version}`, `refs/tags/v${version}`].includes(receipt.source?.ref)
      || receipt.objectPrefix !== 'pulse' || receipt.exactVersionRoot !== `v${version}` || receipt.exactVersionObjectCount !== legacy.length
      || receipt.exactVersionTreeSha256 !== hash(Buffer.from(legacy.map((item) => `${item.sha256}  ${item.relativePath}\n`).join('')))
      || !equal(receipt.objects, legacy)) throw new Error('Published beta.7 legacy receipt mismatch; never substitute a tag rebuild');
  const versions = JSON.parse(get('versions.json'));
  if (versions.schemaVersion !== 'pulse.documentation-versions.v1' || versions.latest !== version) throw new Error('Published version catalog identity differs');
  const segments = new Set([`v${version}`, ...plan.archives.map((item) => item.segment)]);
  if (!equal(versions.versions.map((item) => item.segment).sort(), [...segments].sort())) throw new Error('Unexpected published version catalog');
  for (const archive of plan.archives) {
    const prefix = archive.segment + '/', entries = manifest.objects.filter((item) => item.path.startsWith(prefix));
    const tree = hash(Buffer.from(entries.map((item) => `${item.path.slice(prefix.length)}\0${item.bytes}\0${item.sha256}\n`).join('')));
    if (entries.length !== archive.fileCount || entries.reduce((sum, item) => sum + item.bytes, 0) !== archive.bytes || tree !== archive.treeSha256) throw new Error(`Published archive differs from WEB-00 baseline: ${archive.segment}`);
  }
  for (const segment of segments) {
    for (const path of ['index.html', 'getting-started/index.html', 'reference/cli/index.html', 'release-manifest.json', 'site-version-manifest.json', 'assets/site.css', 'assets/site.js']) required(manifest.objects, `${segment}/${path}`);
    const release = JSON.parse(get(`${segment}/release-manifest.json`));
    if (release.releaseVersion !== segment.slice(1)) throw new Error('Exact release manifest differs');
  }
  return segments;
}
export async function capture({ adapter, output, plan, provenance = 'filesystem-simulation', retryOptions }) {
  fresh(output); const paths = await retry(() => adapter.list(), retryOptions);
  if (!paths.length || !equal(paths, [...new Set(paths)].sort())) throw new Error('Invalid complete scoped inventory');
  const objects = [];
  for (const path of paths) {
    safePath(path); const stored = await retry(() => adapter.read(`pulse/${path}`), retryOptions);
    if (!stored) throw new Error(`Capture disappeared: ${path}`);
    objects.push(entry(path, stored)); putFile(output, `objects/${path}`, stored.body);
  }
  const manifest = { schemaVersion: 'pulse.website-recovery.v1', kind: 'published-prefix', provenance, sourcePrefix: 'pulse', planSha256: hash(json(plan)), objects };
  putFile(output, 'plan.json', json(plan)); validateSnapshot(output, manifest, plan);
  // A quiet old writer is required. A second complete pass rejects churn.
  if (!equal(paths, await retry(() => adapter.list(), retryOptions))) throw new Error('Storage inventory changed during capture');
  for (const item of objects) if (!identical(await retry(() => adapter.read(`pulse/${item.path}`), retryOptions), item)) throw new Error(`Storage changed during capture: ${item.path}`);
  putFile(output, 'recovery.json', json(manifest)); return verifyRecovery(output, hash(json(manifest)));
}
export function verifyRecovery(root, approvedDigest) {
  if (!digest(approvedDigest)) throw new Error('Externally reviewed recovery SHA-256 required');
  const bytes = readFileSync(join(root, 'recovery.json'));
  if (hash(bytes) !== approvedDigest) throw new Error('Recovery manifest authentication mismatch');
  const manifest = JSON.parse(bytes);
  if (manifest.schemaVersion !== 'pulse.website-recovery.v1' || !['published-prefix', 'checked-website'].includes(manifest.kind)
      || !Array.isArray(manifest.objects) || !manifest.objects.length) throw new Error('Invalid recovery manifest');
  const paths = [];
  for (const item of manifest.objects) {
    safePath(item.path); responseHeaders({ headers: item.headers });
    if (!digest(item.sha256) || !Number.isSafeInteger(item.bytes) || item.bytes < 0 || item.contentType !== item.headers.ContentType || item.cacheControl !== item.headers.CacheControl) throw new Error('Invalid recovery inventory');
    const path = `${manifest.kind === 'published-prefix' ? 'objects' : 'artifact'}/${item.path}`, body = readFileSync(join(root, path));
    if (body.length !== item.bytes || hash(body) !== item.sha256) throw new Error(`Recovery bytes mismatch: ${item.path}`);
    paths.push(path);
  }
  if (!equal(manifest.objects.map((item) => item.path), [...new Set(manifest.objects.map((item) => item.path))].sort())) throw new Error('Duplicate/unsorted recovery inventory');
  const sidecars = manifest.kind === 'published-prefix' ? ['plan.json'] : ['binding.json'];
  if (!equal(files(root), [...paths, ...sidecars, 'recovery.json'].sort())) throw new Error('Incomplete or unsealed recovery files');
  let candidate = null;
  if (manifest.kind === 'published-prefix') validateSnapshot(root, manifest, readJson(join(root, 'plan.json')));
  else {
    const binding = readJson(join(root, 'binding.json')); candidate = verifyArtifact(join(root, 'artifact'));
    if (manifest.provenance !== 'authenticated-main-push-artifact' || hash(json(binding)) !== manifest.bindingSha256 || candidate.digest !== manifest.candidateDigest
        || binding.schemaVersion !== 'pulse.website-artifact-binding.v1' || binding.repository !== candidate.manifest.website.repository || binding.commit !== candidate.manifest.website.commit
        || binding.candidateDigest !== candidate.digest || !/^sha256:[a-f0-9]{64}$/.test(binding.archiveDigest || '')
        || binding.name !== `website-${binding.commit}-${binding.runId}-${binding.attempt}` || !Number.isSafeInteger(binding.artifactId) || binding.artifactId < 1
        || !Number.isSafeInteger(binding.runId) || binding.runId < 1 || !Number.isSafeInteger(binding.attempt) || binding.attempt < 1
        || !equal(candidate.manifest.build, { runId: binding.runId, attempt: binding.attempt, event: 'push' }) || !candidate.manifest.production) throw new Error('Retained candidate provenance differs');
  }
  return { root, manifest, digest: approvedDigest, candidate };
}
export async function retain({ artifact, binding, output, token, api }) {
  const candidate = verifyArtifact(artifact); await verifyBinding(binding, candidate, token, api); fresh(output);
  const objects = files(artifact).map((path) => {
    const body = readFileSync(join(artifact, path)); putFile(output, 'artifact/' + path, body);
    return entry(path, { body, contentType: 'application/octet-stream', cacheControl: cache.immutable });
  });
  const manifest = { schemaVersion: 'pulse.website-recovery.v1', kind: 'checked-website', provenance: 'authenticated-main-push-artifact', candidateDigest: candidate.digest, bindingSha256: hash(json(binding)), objects };
  putFile(output, 'binding.json', json(binding)); putFile(output, 'recovery.json', json(manifest)); return verifyRecovery(output, hash(json(manifest)));
}
export async function backup({ root, approvedDigest, adapter, retryOptions }) {
  const recovery = verifyRecovery(root, approvedDigest), paths = files(root);
  // Commit the authenticated manifest last; incomplete backups cannot be selected.
  paths.sort((a, b) => Number(a === 'recovery.json') - Number(b === 'recovery.json') || a.localeCompare(b));
  const entries = paths.map((path) => { const body = readFileSync(join(root, path)); return { ...entry(path, { body, contentType: 'application/octet-stream', cacheControl: cache.immutable }), body }; });
  for (const item of entries) {
    const stored = await retry(() => adapter.read(`pulse-web06-backup/${approvedDigest}/${item.path}`), retryOptions);
    if (stored && !identical(stored, item)) throw new Error(`Backup collision: ${item.path}`);
  }
  for (const item of entries) await retry(async () => {
    const key = `pulse-web06-backup/${approvedDigest}/${item.path}`, stored = await adapter.read(key);
    if (stored && !identical(stored, item)) throw new Error(`Backup collision: ${item.path}`);
    if (!stored) await adapter.put(key, item.body, item);
    if (!identical(await adapter.read(key), item)) throw new Error(`Backup read-back mismatch: ${item.path}`);
  }, retryOptions);
  return { schemaVersion: 'pulse.website-backup-result.v1', recoverySha256: recovery.digest, provenance: recovery.manifest.provenance, files: entries.length };
}
export async function fetchRecovery({ output, approvedDigest, adapter, retryOptions }) {
  if (!digest(approvedDigest)) throw new Error('Externally reviewed recovery SHA-256 required'); fresh(output);
  const get = async (path) => {
    safePath(path); const stored = await retry(() => adapter.read(`pulse-web06-backup/${approvedDigest}/${path}`), retryOptions);
    if (!stored || stored.contentType !== 'application/octet-stream' || stored.cacheControl !== cache.immutable) throw new Error(`Backup object missing/metadata differs: ${path}`);
    putFile(output, path, stored.body); return stored.body;
  };
  const bytes = await get('recovery.json');
  if (hash(bytes) !== approvedDigest) throw new Error('Backup manifest authentication mismatch');
  const manifest = JSON.parse(bytes);
  if (manifest.schemaVersion !== 'pulse.website-recovery.v1' || !['published-prefix', 'checked-website'].includes(manifest.kind) || !Array.isArray(manifest.objects)) throw new Error('Invalid backup manifest');
  for (const item of manifest.objects) await get(`${manifest.kind === 'published-prefix' ? 'objects' : 'artifact'}/${safePath(item.path)}`);
  await get(manifest.kind === 'published-prefix' ? 'plan.json' : 'binding.json');
  return verifyRecovery(output, approvedDigest);
}
export function exactReceipts(recovery) {
  const plan = readJson(join(recovery.root, 'plan.json'));
  const segments = validateSnapshot(recovery.root, recovery.manifest, plan);
  return [...segments].map((segment) => {
    const objects = recovery.manifest.objects.filter((item) => item.path.startsWith(segment + '/'));
    const release = readJson(join(recovery.root, 'objects', segment, 'release-manifest.json'));
    // Beta.7 source is anchored to its original deployment receipt; archived
    // source identities are separately pinned in the reviewed recovery plan.
    // Their byte identity is established by the original WEB-00 tree digest.
    const sourceCommit = segment === `v${plan.releaseVersion}` ? plan.sourceCommit : plan.archives.find((item) => item.segment === segment)?.sourceCommit;
    if (!/^[a-f0-9]{40}$/.test(sourceCommit || '')) throw new Error(`Archived source provenance unavailable: ${segment}`);
    const path = `deployments/exact/${segment}.json`, existing = recovery.manifest.objects.find((item) => item.path === path);
    let body = json({ schemaVersion: 'pulse.website-exact.v1', releaseVersion: release.releaseVersion, sourceCommit, recoverySha256: recovery.digest, objects });
    if (existing) {
      const bytes = readFileSync(join(recovery.root, 'objects', path)), receipt = JSON.parse(bytes);
      if (receipt.schemaVersion !== 'pulse.website-exact.v1' || receipt.releaseVersion !== release.releaseVersion || receipt.sourceCommit !== sourceCommit
          || !equal(receipt.objects, objects) || existing.contentType !== 'application/json; charset=utf-8' || existing.cacheControl !== cache.immutable) throw new Error(`Existing exact preservation receipt differs: ${segment}`);
      body = bytes;
    }
    return { body, path, bytes: body.length, sha256: hash(body), contentType: 'application/json; charset=utf-8', cacheControl: cache.immutable, sourceCommit };
  });
}
export async function restore({ root, approvedDigest, config, adapter, mutableOnly = false, productionRollback = false, retryOptions }) {
  validateConfig(config);
  if (productionRollback) {
    if (config.environment !== 'website-production' || !mutableOnly || cutoverGate(config).snapshotSha256 !== approvedDigest) throw new Error('Reviewed initial production rollback snapshot required');
  } else if (config.environment !== 'website-staging') throw new Error('Recovery restoration requires isolated staging authority');
  const recovery = verifyRecovery(root, approvedDigest);
  if (productionRollback && !approvedSnapshot(recovery, config)) throw new Error('Production rollback rejects simulated or unapproved recovery');
  if (recovery.manifest.kind !== 'published-prefix') throw new Error('Published snapshot required for restore');
  const mutable = (path) => ['.nojekyll', '404.html', 'index.html', 'favicon.svg', 'public-site-manifest.json', 'site-manifest.json', 'versions.json'].includes(path) || path.startsWith('latest/');
  const entries = recovery.manifest.objects.filter((item) => !mutableOnly || mutable(item.path));
  const receipts = exactReceipts(recovery);
  if (productionRollback) {
    for (const item of recovery.manifest.objects.filter((item) => receipts.some((receipt) => item.path.startsWith(receipt.path.slice('deployments/exact/'.length, -5) + '/')))) {
      if (!identical(await retry(() => adapter.read(`${config.objectPrefix}/${item.path}`), retryOptions), item)) throw new Error(`Exact rollback preservation differs: ${item.path}`);
    }
  }
  const all = mutableOnly ? entries : [...entries, ...receipts.filter((receipt) => !entries.some((item) => item.path === receipt.path))];
  for (const item of all) {
    const stored = await retry(() => adapter.read(`${config.objectPrefix}/${item.path}`), retryOptions);
    if (stored && !identical(stored, { ...item, headers: item.headers || { ContentType: item.contentType, CacheControl: item.cacheControl, Metadata: { 'pulse-sha256': item.sha256 } } }) && !(mutableOnly && mutable(item.path))) throw new Error(`Restore collision: ${item.path}`);
  }
  all.sort((a, b) => Number(['index.html', 'latest/index.html'].includes(a.path)) - Number(['index.html', 'latest/index.html'].includes(b.path)) || a.path.localeCompare(b.path));
  for (const item of all) await retry(async () => {
    const key = `${config.objectPrefix}/${item.path}`, expected = { ...item, headers: item.headers || { ContentType: item.contentType, CacheControl: item.cacheControl, Metadata: { 'pulse-sha256': item.sha256 } } }, stored = await adapter.read(key);
    if (stored && !identical(stored, expected) && !mutableOnly) throw new Error(`Restore collision: ${item.path}`);
    if (!identical(stored, expected)) await adapter.put(key, item.body || readFileSync(join(root, 'objects', item.path)), expected);
    if (!identical(await adapter.read(key), expected)) throw new Error(`Restore read-back mismatch: ${item.path}`);
  }, retryOptions);
  for (const item of all) if (!matches(await retry(() => adapter.read(`${config.objectPrefix}/${item.path}`), retryOptions), item)) throw new Error(`Final restore mismatch: ${item.path}`);
  return { schemaVersion: 'pulse.website-restore-result.v1', recoverySha256: approvedDigest, objectPrefix: config.objectPrefix, mutableOnly, productionRollback, objects: all.length,
    exactReleases: Object.fromEntries(receipts.map((item) => [item.path.slice('deployments/exact/v'.length, -5), { sourceCommit: item.sourceCommit, receiptPath: item.path, receiptSha256: item.sha256 }])) };
}
export async function verifySnapshotPublic(recovery, config, fetcher = fetch, retryOptions = { attempts: 8, delayMs: 10000 }, exactOnly = false) {
  const paths = exactOnly ? ['site-manifest.json', 'public-site-manifest.json'] : ['index.html', 'latest/index.html', 'latest/getting-started/index.html', 'versions.json', 'site-manifest.json', 'public-site-manifest.json'];
  const segments = validateSnapshot(recovery.root, recovery.manifest, readJson(join(recovery.root, 'plan.json')));
  for (const segment of segments) paths.push(`${segment}/index.html`, `${segment}/getting-started/index.html`, `${segment}/reference/cli/index.html`, `${segment}/assets/site.css`, `${segment}/assets/site.js`, `${segment}/site-version-manifest.json`);
  const probes = paths.map((path) => ({ path, url: path === 'index.html' ? '/' : '/' + path.replace(/index\.html$/, ''), method: path.endsWith('/reference/cli/index.html') ? 'HEAD' : 'GET', status: 200 }));
  if (!exactOnly) probes.push({ path: '404.html', url: '/web06-missing/', method: 'GET', status: 404 }, { path: '404.html', url: '/v0.0.0-web06-missing/', method: 'GET', status: 404 });
  const beta5 = recovery.manifest.objects.some((item) => item.path.startsWith('v1.0.0-beta.5/'));
  if (!beta5 && !exactOnly) probes.push({ path: '404.html', url: '/v1.0.0-beta.5/', method: 'GET', status: 404 });
  for (const probe of probes) {
    const item = required(recovery.manifest.objects, probe.path);
    await retry(async () => {
      const response = await fetcher(config.origin + probe.url, { method: probe.method, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(20000) });
      if (response.status !== probe.status || !response.headers.get('x-served-by') || response.headers.get('content-type') !== item.contentType || response.headers.get('cache-control') !== item.cacheControl) throw new Error(`Snapshot public metadata/status differs: ${probe.url}`);
      if (probe.method === 'HEAD' ? Number(response.headers.get('content-length')) !== item.bytes : hash(Buffer.from(await response.arrayBuffer())) !== item.sha256) throw new Error(`Snapshot public bytes differ: ${probe.url}`);
    }, retryOptions);
  }
  return { schemaVersion: 'pulse.website-snapshot-public.v1', recoverySha256: recovery.digest, origin: config.origin, checked: probes.length, beta5ExistingKeys: beta5 };
}
export async function registerExact({ root, approvedDigest, config, adapter, retryOptions }) {
  const recovery = verifyRecovery(root, approvedDigest);
  if (!approvedSnapshot(recovery, config)) throw new Error('Snapshot has no committed human-reviewed production preservation approval');
  const receipts = exactReceipts(recovery);
  // Check every retained exact object and the original receipt before writes.
  const original = recovery.manifest.objects.filter((item) => receipts.some((receipt) => item.path.startsWith(receipt.path.slice('deployments/exact/'.length, -5) + '/')) || /^deployments\/v[^/]+\.json$/.test(item.path));
  for (const item of original) if (!identical(await retry(() => adapter.read('pulse/' + item.path), retryOptions), item)) throw new Error(`Published preservation bytes/metadata differ: ${item.path}`);
  for (const receipt of receipts) {
    const stored = await retry(() => adapter.read('pulse/' + receipt.path), retryOptions);
    if (stored && !matches(stored, receipt)) throw new Error(`Immutable preservation receipt collision: ${receipt.path}`);
  }
  for (const receipt of receipts) await retry(async () => {
    const key = 'pulse/' + receipt.path, stored = await adapter.read(key);
    if (stored && !matches(stored, receipt)) throw new Error(`Immutable preservation receipt collision: ${receipt.path}`);
    if (!stored) await adapter.put(key, receipt.body, receipt);
    if (!matches(await adapter.read(key), receipt)) throw new Error(`Preservation receipt read-back differs: ${receipt.path}`);
  }, retryOptions);
  return { schemaVersion: 'pulse.website-preservation-result.v1', recoverySha256: approvedDigest, exactReleases: Object.fromEntries(receipts.map((item) => [item.path.slice('deployments/exact/v'.length, -5), { sourceCommit: item.sourceCommit, receiptPath: item.path, receiptSha256: item.sha256 }])) };
}
export function retainedApproval(recovery, config) {
  const approved = config.retainedArtifacts?.[recovery.digest], candidate = recovery.candidate;
  if (!candidate || !approved || approved.candidateSha256 !== candidate.digest || approved.websiteCommit !== candidate.manifest.website.commit || approved.sourceCommit !== candidate.manifest.source.commit) throw new Error('Durable candidate lacks committed reviewed identity approval');
  return candidate;
}
function approvedSnapshot(recovery, config) {
  const provenance = recovery.manifest.provenance;
  if (provenance === 'protected-storage-capture') return config.recoveryApprovals?.[recovery.digest] === provenance;
  return provenance === 'operator-storage-capture' && config.cutover?.schemaVersion === 'pulse.website-cutover.v2'
    && cutoverGate(config).snapshotSha256 === recovery.digest;
}

