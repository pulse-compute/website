import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir, devNull } from 'node:os';
import { createHash } from 'node:crypto';
import { cutoverGate } from './cutover.mjs';
import { originExactProof } from './owner-handoff.mjs';
import { hash, json, safePath, cache, verifyArtifact, readJson, files } from './artifact.mjs';
export function validateConfig(config) {
  if (config.schemaVersion !== 'pulse.website-deployment.v1' || config.repository !== 'pulse-compute/website'
      || config.basePath !== '/' || config.checksWorkflow !== '.github/workflows/checks.yml'
      || typeof config.productionEnabled !== 'boolean' || !config.exactReleases || Array.isArray(config.exactReleases)) throw new Error('Invalid deployment authority');
  if (config.environment === 'website-production') {
    if (config.origin !== 'https://pulsecompute.io' || config.objectPrefix !== 'pulse') throw new Error('Invalid production authority');
  } else if (config.environment === 'website-staging') {
    const origin = new URL(config.origin);
    if (origin.protocol !== 'https:' || origin.origin !== config.origin || origin.hostname === 'pulsecompute.io' || origin.username || origin.password
        || !/^pulse-web06-staging-[a-z0-9-]+$/.test(config.objectPrefix) || config.productionEnabled !== false) throw new Error('Invalid isolated staging authority');
  } else throw new Error('Invalid deployment environment');
  return config;
}
export function stagingGuard(config, env = process.env) {
  validateConfig(config);
  if (config.environment !== 'website-staging' || config.stagingEnabled !== true || config.activeWriter !== config.repository) throw new Error('Staging writer disabled');
  protectedContext(config, env, 'website-stage.yml');
}
function protectedContext(config, env, workflow) {
  if (env.GITHUB_REPOSITORY !== config.repository || env.GITHUB_REF !== 'refs/heads/main'
      || env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_WORKFLOW_REF !== `${config.repository}/.github/workflows/${workflow}@refs/heads/main`
      || env.PULSE_DEPLOYMENT_ENVIRONMENT !== config.environment) throw new Error('Protected deployment context required');
}
export function productionGuard(config, env = process.env) {
  validateConfig(config);
  if (!config.productionEnabled || config.activeWriter !== config.repository) throw new Error('Website production writer disabled: complete WEB-06 handoff first');
  if (config.environment !== 'website-production') throw new Error('Production environment required');
  cutoverGate(config);
  protectedContext(config, env, 'website-deploy.yml');
}
export function filesystemAdapter(root) {
  const path = (key) => join(root, 'objects', safePath(key));
  const meta = (key) => join(root, 'metadata', safePath(key) + '.json');
  return {
    async listExact(tag) {
      if (!/^v\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(tag)) throw new Error('Invalid exact prefix');
      const directory = join(root, 'objects');
      return existsSync(directory) ? files(directory).filter(p => p.startsWith(`pulse/${tag}/`)).map(p => p.slice(6)) : [];
    },
    async read(key) {
      if (!existsSync(path(key))) return null;
      if (!existsSync(meta(key))) throw new Error(`Storage metadata missing: ${key}`);
      return { ...readJson(meta(key)), body: readFileSync(path(key)) };
    },
    async put(key, body, entry) {
      mkdirSync(dirname(path(key)), { recursive: true }); mkdirSync(dirname(meta(key)), { recursive: true });
      writeFileSync(path(key), body); writeFileSync(meta(key), json({ contentType: entry.contentType, cacheControl: entry.cacheControl, sha256: entry.sha256, headers: entry.headers || { ContentType: entry.contentType, CacheControl: entry.cacheControl, Metadata: entry.sha256 ? { 'pulse-sha256': entry.sha256 } : {} } }));
    },
  };
}
export function awsOptions(env) {
  const bucket = env.FASTLY_OBJECT_STORAGE_BUCKET, region = env.FASTLY_OBJECT_STORAGE_REGION, endpoint = env.FASTLY_OBJECT_STORAGE_ENDPOINT;
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket || '') || !/^[a-z0-9-]+$/.test(region || '') || endpoint !== `https://${region}.object.fastlystorage.app`) throw new Error('Invalid Fastly Object Storage endpoint/bucket/region');
  if (!env.FASTLY_OBJECT_STORAGE_ACCESS_KEY_ID || !env.FASTLY_OBJECT_STORAGE_SECRET_ACCESS_KEY) throw new Error('Missing named storage credentials');
  const clean = Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith('AWS_') && !name.startsWith('FASTLY_') && name !== 'GITHUB_TOKEN'));
  Object.assign(clean, { AWS_ACCESS_KEY_ID: env.FASTLY_OBJECT_STORAGE_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY: env.FASTLY_OBJECT_STORAGE_SECRET_ACCESS_KEY,
    AWS_REGION: region, AWS_DEFAULT_REGION: region, AWS_CONFIG_FILE: devNull, AWS_SHARED_CREDENTIALS_FILE: devNull, AWS_EC2_METADATA_DISABLED: 'true',
    AWS_REQUEST_CHECKSUM_CALCULATION: 'when_required', AWS_RESPONSE_CHECKSUM_VALIDATION: 'when_required', AWS_PAGER: '', AWS_CLI_AUTO_PROMPT: 'off' });
  return { args: ['--bucket', bucket, '--region', region, '--endpoint-url', endpoint], env: clean };
}
export function awsAdapter(config, env = process.env, run = execFileSync) {
  if (config.environment === 'website-staging') stagingGuard(config, env); else productionGuard(config, env);
  return storageAdapter(config.objectPrefix, env, run);
}
export function captureAwsAdapter(env = process.env, run = execFileSync) {
  protectedContext({ repository: 'pulse-compute/website', environment: 'website-recovery' }, env, 'website-recovery.yml');
  return storageAdapter('pulse', env, run, true, true);
}
// Explicit operator command, never a substitute for protected workflow context.
// Capture cannot write; registration can only add receipts; rollback can only
// restore the saved mutable selection. No bucket-wide sync/delete is exposed.
export function maintenanceAwsAdapter(operation, config, env = process.env, run = execFileSync) {
  validateConfig(config);
  if (env.CI || env.GITHUB_ACTIONS || config.environment !== 'website-production'
      || !['capture', 'register', 'rollback'].includes(operation)) throw new Error('Maintenance commands require a local operator and production configuration');
  if (operation !== 'capture') {
    if (!config.productionEnabled || config.activeWriter !== config.repository
        || cutoverGate(config).schemaVersion !== 'pulse.website-cutover.v2') throw new Error('Reviewed maintenance-window activation required');
  }
  const storage = storageAdapter('pulse', env, run, operation === 'capture', operation === 'capture');
  if (operation === 'capture') return storage;
  return { read: storage.read, async put(key, body, entry) {
    const permitted = operation === 'register'
      ? /^pulse\/deployments\/exact\/v[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?\.json$/.test(key)
      : /^pulse\/(?:latest\/.+|\.nojekyll|404\.html|index\.html|favicon\.svg|public-site-manifest\.json|site-manifest\.json|versions\.json)$/.test(key);
    if (!permitted) throw new Error('Object outside maintenance operation scope');
    return storage.put(key, body, entry);
  } };
}
export function preservationAwsAdapter(env = process.env, run = execFileSync) {
  // A narrow exception permits additive reviewed receipts, never version data.
  const reader = captureAwsAdapter(env, run), writer = storageAdapter('pulse', env, run);
  return { read: reader.read, async put(key, body, entry) {
    if (!/^pulse\/deployments\/exact\/v[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?\.json$/.test(key)) throw new Error('Only exact preservation receipts may be registered');
    return writer.put(key, body, entry);
  } };
}
export function backupAwsAdapter(env = process.env, run = execFileSync, config = null) {
  if (env.PULSE_DEPLOYMENT_ENVIRONMENT === 'website-production') productionGuard(config, env);
  const workflow = env.PULSE_DEPLOYMENT_ENVIRONMENT === 'website-staging' ? 'website-stage.yml' : env.PULSE_DEPLOYMENT_ENVIRONMENT === 'website-production' ? 'website-deploy.yml' : 'website-recovery.yml';
  protectedContext({ repository: 'pulse-compute/website', environment: env.PULSE_DEPLOYMENT_ENVIRONMENT }, env, workflow);
  if (!['website-staging', 'website-recovery', 'website-production'].includes(env.PULSE_DEPLOYMENT_ENVIRONMENT) || !env.FASTLY_BACKUP_BUCKET
      || env.FASTLY_BACKUP_BUCKET === env.FASTLY_OBJECT_STORAGE_BUCKET) throw new Error('Independent backup bucket required');
  const mapped = { ...env };
  for (const field of ['BUCKET', 'REGION', 'ENDPOINT', 'ACCESS_KEY_ID', 'SECRET_ACCESS_KEY']) mapped[`FASTLY_OBJECT_STORAGE_${field}`] = env[`FASTLY_BACKUP_${field}`];
  return storageAdapter('pulse-web06-backup', mapped, run, env.PULSE_DEPLOYMENT_ENVIRONMENT !== 'website-recovery');
}
function storageAdapter(prefix, env, run, readOnly = false, allowList = false) {
  const options = awsOptions(env);
  const command = (args) => run('aws', args, { env: options.env, encoding: 'utf8', timeout: 300000, maxBuffer: 4 * 1024 * 1024 });
  if (!/aws-cli\/2\./.test(command(['--version']))) throw new Error('AWS CLI v2 required');
  const scoped = (key) => { safePath(key); if (!key.startsWith(`${prefix}/`)) throw new Error('Object outside scoped prefix'); return key; };
  return {
    async listExact(tag) {
      if (!/^v\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(tag)) throw new Error('Invalid exact prefix');
      const requested = `${prefix}/${tag}/`, keys = [], seen = new Set(); let token;
      do {
        const page = JSON.parse(command(['s3api', 'list-objects-v2', ...options.args, '--prefix', requested, '--no-paginate', '--output', 'json', ...(token ? ['--continuation-token', token] : [])]));
        for (const item of page.Contents || []) {
          scoped(item.Key); if (!item.Key.startsWith(requested)) throw new Error('Object outside exact prefix');
          keys.push(item.Key.slice(prefix.length + 1));
        }
        token = page.IsTruncated ? page.NextContinuationToken : null;
        if (page.IsTruncated && (!token || seen.has(token))) throw new Error('Invalid storage pagination');
        seen.add(token);
      } while (token);
      if (new Set(keys).size !== keys.length) throw new Error('Duplicate storage keys');
      return keys.sort();
    },
    ...(allowList ? { async list() {
      const keys = []; let token; const seen = new Set();
      do {
        const page = JSON.parse(command(['s3api', 'list-objects-v2', ...options.args, '--prefix', prefix + '/', '--no-paginate', '--output', 'json', ...(token ? ['--continuation-token', token] : [])]));
        for (const item of page.Contents || []) { scoped(item.Key); keys.push(item.Key.slice(prefix.length + 1)); }
        token = page.IsTruncated ? page.NextContinuationToken : null;
        if (page.IsTruncated && (!token || seen.has(token))) throw new Error('Invalid storage pagination');
        seen.add(token);
      } while (token);
      if (new Set(keys).size !== keys.length) throw new Error('Duplicate storage keys');
      return keys.sort();
    } } : {}),
    async read(key) {
      scoped(key); let head;
      try { head = JSON.parse(command(['s3api', 'head-object', ...options.args, '--key', key, '--output', 'json'])); }
      catch (error) { if (/\(404\)|\(NoSuchKey\)|\(NotFound\)/.test(String(error.stderr))) return null; throw error; }
      const temporary = mkdtempSync(join(tmpdir(), 'pulse-object-'));
      try {
        command(['s3api', 'get-object', ...options.args, '--key', key, join(temporary, 'body')]);
        const headers = Object.fromEntries(['ContentType', 'CacheControl', 'ContentEncoding', 'ContentLanguage', 'ContentDisposition', 'Expires', 'WebsiteRedirectLocation', 'Metadata']
          .filter((name) => head[name] !== undefined).map((name) => [name, head[name]]));
        headers.Metadata ||= {};
        return { body: readFileSync(join(temporary, 'body')), contentType: head.ContentType, cacheControl: head.CacheControl, sha256: head.Metadata?.['pulse-sha256'], headers };
      } finally { rmSync(temporary, { recursive: true, force: true }); }
    },
    async put(key, body, entry) {
      if (readOnly) throw new Error('Read-only storage authority');
      scoped(key); const temporary = mkdtempSync(join(tmpdir(), 'pulse-upload-'));
      try {
        writeFileSync(join(temporary, 'body'), body);
        const headers = entry.headers || { ContentType: entry.contentType, CacheControl: entry.cacheControl, Metadata: { 'pulse-sha256': entry.sha256 } };
        writeFileSync(join(temporary, 'input.json'), json({ Bucket: env.FASTLY_OBJECT_STORAGE_BUCKET, Key: key, ...headers }));
        command(['s3api', 'put-object', '--region', env.FASTLY_OBJECT_STORAGE_REGION, '--endpoint-url', env.FASTLY_OBJECT_STORAGE_ENDPOINT,
          '--cli-input-json', 'file://' + join(temporary, 'input.json'), '--body', join(temporary, 'body')]);
      } finally { rmSync(temporary, { recursive: true, force: true }); }
    },
  };
}
export const matches = (stored, entry) => !!stored && stored.body.length === entry.bytes && hash(stored.body) === entry.sha256
  && stored.contentType === entry.contentType && stored.cacheControl === entry.cacheControl
  && (!entry.headers || canonicalHeaders(stored.headers) === canonicalHeaders(entry.headers));
const canonicalHeaders = (headers) => JSON.stringify(headers ? Object.fromEntries(Object.entries(headers).sort().map(([key, value]) => [key, key === 'Metadata' ? Object.fromEntries(Object.entries(value).sort()) : value])) : null);
export async function retry(operation, { attempts = 4, delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), delayMs = 1000 } = {}) {
  let error;
  for (let i = 0; i < attempts; i++) { try { return await operation(); } catch (cause) { error = cause; if (i + 1 < attempts) await delay(delayMs); } }
  throw error;
}
export async function exactProof(candidate, config, adapter) {
  if (config.cutover?.schemaVersion === 'pulse.website-cutover.v3') return originExactProof(candidate, config, adapter);
  const version = candidate.manifest.source.releaseVersion, approved = config.exactReleases[version];
  if (!approved || approved.sourceCommit !== candidate.manifest.source.commit || !/^[a-f0-9]{64}$/.test(approved.receiptSha256 || '')
      || approved.receiptPath !== `deployments/exact/v${version}.json`) throw new Error('Exact release has no reviewed preservation receipt; complete WEB-06 recovery');
  const stored = await retry(() => adapter.read(`${config.objectPrefix}/${approved.receiptPath}`));
  if (!stored || hash(stored.body) !== approved.receiptSha256 || stored.contentType !== 'application/json; charset=utf-8' || stored.cacheControl !== cache.immutable) throw new Error('Exact preservation receipt bytes/metadata mismatch');
  const proof = JSON.parse(stored.body), prefix = `v${version}/`;
  if (proof.schemaVersion !== 'pulse.website-exact.v1' || proof.sourceCommit !== approved.sourceCommit || proof.releaseVersion !== version
      || !Array.isArray(proof.objects) || !proof.objects.length) throw new Error('Invalid exact preservation identity');
  const seen = new Set();
  for (const entry of proof.objects) {
    safePath(entry.path);
    if (!entry.path.startsWith(prefix) || seen.has(entry.path) || !/^[a-f0-9]{64}$/.test(entry.sha256 || '') || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0
        || typeof entry.contentType !== 'string' || typeof entry.cacheControl !== 'string') throw new Error('Invalid exact preservation object');
    seen.add(entry.path);
    if (!matches(await retry(() => adapter.read(`${config.objectPrefix}/${entry.path}`)), entry)) throw new Error(`Published exact bytes/metadata differ: ${entry.path}`);
  }
  for (const path of ['index.html', 'getting-started/index.html', 'release-manifest.json', 'site-version-manifest.json']) if (!seen.has(prefix + path)) throw new Error(`Incomplete exact preservation proof: ${path}`);
  return { ...approved, objects: proof.objects };
}
async function fetchBounded(fetcher, url, options = {}) {
  const response = await fetcher(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(20000), cache: 'no-store' });
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
  return response;
}

export async function verifyReleaseTag(candidate, fetcher = fetch) {
  const source = candidate.manifest.source;
  const api = 'https://api.github.com/repos/pulse-compute/pulse';
  let identity = (await (await fetchBounded(fetcher, `${api}/git/ref/tags/${encodeURIComponent(source.tag)}`)).json()).object;
  const seen = new Set();
  for (let depth = 0; identity?.type === 'tag' && depth < 4; depth++) {
    if (!/^[a-f0-9]{40}$/.test(identity.sha || '') || seen.has(identity.sha)) throw new Error('Invalid annotated release tag');
    seen.add(identity.sha);
    identity = (await (await fetchBounded(fetcher, `${api}/git/tags/${identity.sha}`)).json()).object;
  }
  if (identity?.type !== 'commit' || identity.sha !== source.commit) throw new Error('Published Pulse tag no longer resolves to selected source');
  return { tag: source.tag, commit: identity.sha };
}

// Pulse's released packer replaces workspace protocols with the exact release
// version in all three dependency sections. Keep sealed source facts unchanged;
// derive the published expectation here, without executing imported Pulse code.
export function publishedDependencies(source, release, packageName, field) {
  const names = new Set(release.packages.map(entry => entry.name));
  return Object.fromEntries(Object.entries(source || {}).map(([name, version]) => {
    if (typeof version !== 'string') throw new Error(`Invalid source dependency: ${packageName} ${field}.${name}`);
    if (!version.startsWith('workspace:')) return [name, version];
    if (!name.startsWith('@pulse-compute/') || !names.has(name)) throw new Error(`Workspace dependency outside release catalog: ${packageName} ${field}.${name}`);
    return [name, release.releaseVersion];
  }).sort(([a], [b]) => a.localeCompare(b)));
}

export async function verifyNpm(candidate, fetcher = fetch) {
  const release = candidate.release, registry = release.publication?.registry;
  if (registry !== 'https://registry.npmjs.org' || !Array.isArray(release.packages) || !release.packages.length) throw new Error('Invalid released npm catalog');
  const packages = [], names = new Set(release.packages.map((entry) => entry.name));
  if (names.size !== release.packages.length) throw new Error('Duplicate npm package');
  for (const entry of release.packages) {
    if (!/^@pulse-compute\/[a-z0-9-]+$/.test(entry.name) || entry.version !== release.releaseVersion) throw new Error('Invalid release package identity');
    const metadata = await (await fetchBounded(fetcher, `${registry}/${encodeURIComponent(entry.name)}/${encodeURIComponent(entry.version)}`)).json();
    if (metadata.name !== entry.name || metadata.version !== entry.version || (metadata.gitHead && metadata.gitHead !== candidate.manifest.source.commit)) throw new Error(`npm identity mismatch: ${entry.name}`);
    const facts = candidate.packageFacts.find((fact) => fact.name === entry.name);
    if (!facts) throw new Error('Missing source package facts');
    const sorted = (value) => Object.entries(value || {}).sort(([a], [b]) => a.localeCompare(b));
    for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
      const expected = publishedDependencies(facts[field], release, entry.name, field);
      if (JSON.stringify(sorted(metadata[field])) !== JSON.stringify(sorted(expected))) throw new Error(`npm published dependency facts mismatch: ${entry.name} ${field}`);
    }
    for (const [name, version] of Object.entries({ ...metadata.dependencies, ...metadata.optionalDependencies, ...metadata.peerDependencies })) if (names.has(name) && version !== release.releaseVersion) throw new Error(`npm dependency mismatch: ${entry.name} -> ${name}`);
    const integrity = /^sha512-([A-Za-z0-9+/]+={0,2})$/.exec(metadata.dist?.integrity || '');
    if (!integrity || !/^[a-f0-9]{40}$/.test(metadata.dist?.shasum || '')) throw new Error(`npm integrity missing: ${entry.name}`);
    const tarball = new URL(metadata.dist.tarball);
    if (tarball.origin !== registry || tarball.username || tarball.password || tarball.search || tarball.hash) throw new Error('Untrusted npm tarball URL');
    const response = await fetchBounded(fetcher, tarball.href), sha512 = createHash('sha512'), sha1 = createHash('sha1'); let bytes = 0;
    for await (const chunk of response.body) { bytes += chunk.length; if (bytes > 128 * 1024 * 1024) throw new Error('npm tarball exceeds verification limit'); sha512.update(chunk); sha1.update(chunk); }
    if (!bytes || sha512.digest('base64') !== integrity[1] || sha1.digest('hex') !== metadata.dist.shasum) throw new Error(`npm tarball checksum mismatch: ${entry.name}`);
    packages.push({ name: entry.name, version: entry.version, integrity: metadata.dist.integrity, shasum: metadata.dist.shasum, bytes });
  }
  // Deliberately verify exact versions, not the moving dist-tag: rollback must
  // remain possible after npm's latest tag has advanced. No compiler/install.
  return { schemaVersion: 'pulse.website-npm-verification.v1', artifactSha256: candidate.digest, sourceCommit: candidate.manifest.source.commit, packages };
}
export function selection(candidate, phase) {
  if (!['landing', 'docs'].includes(phase)) throw new Error('Phase must be landing or docs');
  const rank = (entry) => entry.cacheClass === 'immutable' ? 0 : entry.path === (phase === 'landing' ? 'index.html' : 'latest/index.html') ? 2 : 1;
  return candidate.manifest.objects.filter((entry) => entry.phases.includes(phase)).sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path));
}
// The render lock may still be a historical proof. Production selection is
// separately reviewed, so enabling the writer cannot publish that old proof.
export function productionSourceGate(candidate, config) {
  if (config.environment !== 'website-production') return;
  const expected = config.productionSource, source = candidate.manifest.source;
  if (!expected || !/^[a-f0-9]{40}$/.test(expected.commit || '')
      || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(expected.releaseVersion || '')
      || expected.tag !== `v${expected.releaseVersion}`) throw new Error('Reviewed production source identity required');
  if (['commit', 'tag', 'releaseVersion'].some((key) => source[key] !== expected[key])) {
    throw new Error(`Artifact source differs from reviewed production source ${expected.tag}; update the source import and checks before delivery`);
  }
}
export function purgeMode(value = 'automatic') {
  if (!['automatic', 'manual'].includes(value)) throw new Error('Purge mode must be automatic or manual');
  return value;
}
export function preparePurge(config, mode = 'automatic', env = process.env, fetcher = fetch) {
  validateConfig(config);
  return purgeMode(mode) === 'manual' ? null : cdn(config, env, fetcher);
}
// Called only after storage read-back succeeds. Manual mode deliberately does
// not probe stale CDN bytes or represent an operator flush as already done.
export async function finishPublication(report, { mode = 'automatic', purge, publicCheck, retryOptions } = {}) {
  purgeMode(mode);
  report.storage = { status: 'verified' };
  report.purge = { mode, status: mode === 'manual' ? 'pending-owner-flush' : 'not-requested' };
  report.freshness = { status: mode === 'manual' ? 'pending-owner-flush' : 'not-checked' };
  report.publicReport = null;
  report.readiness = { status: 'pending' };
  if (mode === 'manual') return report;
  try {
    if (purge) {
      report.purge.status = 'failed';
      await retry(purge, retryOptions);
      report.purge.status = 'completed';
    }
    if (publicCheck) {
      report.readiness.status = 'failed';
      report.freshness.status = 'failed';
      report.publicReport = await publicCheck();
      report.freshness.status = 'verified';
      report.readiness.status = 'verified';
    } else report.freshness.status = 'pending-readiness-check';
    return report;
  } catch (error) {
    if (report.readiness.status === 'failed') report.readiness.error = error.message;
    error.deliveryReport = report;
    throw error;
  }
}
export function cdn(config, env = process.env, fetcher = fetch) {
  validateConfig(config);
  if (!/^[A-Za-z0-9]{10,64}$/.test(env.FASTLY_DOCUMENTATION_SERVICE_ID || '') || !env.FASTLY_DOCUMENTATION_PURGE_TOKEN) throw new Error('Missing/invalid named Fastly purge authority');
  return async () => {
    const response = await fetchBounded(fetcher, `https://api.fastly.com/service/${env.FASTLY_DOCUMENTATION_SERVICE_ID}/purge_all`,
      { method: 'POST', headers: { 'Fastly-Key': env.FASTLY_DOCUMENTATION_PURGE_TOKEN, Accept: 'application/json' } });
    if ((await response.json()).status !== 'ok') throw new Error('Fastly purge did not return ok');
  };
}

export async function responsePolicyGate(candidate, config, fetcher = fetch, phase = 'landing') {
  if (!['landing', 'docs'].includes(phase)) throw new Error('Invalid readiness phase');
  const policy = readJson(join(candidate.root, 'response-policy.json'));
  const targets = (phase === 'landing' ? ['/'] : ['/latest/', '/latest/getting-started/'])
    .map(path => [config.origin + path, policy.contentSecurityPolicy]);
  const demo = candidate.manifest.objects.find((entry) => entry.path.startsWith('demos/') && entry.path.endsWith('.html'));
  if (phase === 'landing' && demo) targets.push([config.origin + '/' + demo.path, policy.demoContentSecurityPolicy]);
  const directives = (value) => {
    if (value.includes(',')) throw new Error('Multiple combined CSP policies require explicit review');
    const result = new Map();
    for (const part of value.split(';')) {
      const [name, ...tokens] = part.trim().split(/\s+/); if (!name) continue;
      if (result.has(name)) throw new Error(`Duplicate CSP directive: ${name}`);
      result.set(name, new Set(tokens));
    }
    return result;
  };
  for (const [url, required] of targets) {
    if (typeof required !== 'string' || !required) throw new Error(`Artifact response policy is missing: ${url}`);
    const response = await fetcher(url, { method: 'HEAD', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(20000) });
    const active = response.headers.get('content-security-policy');
    if (response.status !== 200 || !active || !response.headers.get('x-served-by')) throw new Error(`Public CDN response policy is missing or page unavailable (HTTP ${response.status}): ${url}`);
    let approved;
    try { approved = directives(active); } catch (error) { throw new Error(`${error.message}: ${url}`); }
    for (const [name, tokens] of directives(required)) {
      if ((tokens.has("'none'") || name === 'frame-ancestors') && approved.get(name)?.size !== tokens.size) throw new Error(`Active CSP broadens reviewed artifact directive: ${name}; URL: ${url}; expected: ${[...tokens].join(' ')}; actual: ${[...(approved.get(name) || [])].join(' ')}`);
      for (const token of tokens) if (!approved.get(name)?.has(token)) throw new Error(`Active CSP lacks reviewed artifact directive/token: ${name} ${token}; URL: ${url}`);
    }
  }
  return true;
}
export async function verifyPublic(candidate, config, phase, fetcher = fetch, retryOptions = { attempts: 8, delayMs: 10000 }, exact = null) {
  const selected = selection(candidate, phase), paths = phase === 'landing' ? ['index.html', 'favicon.svg'] : ['latest/index.html', 'latest/getting-started/index.html', 'versions.json', 'website-manifest.json', 'favicon.svg'];
  const asset = selected.find((entry) => entry.path.startsWith('_astro/') && entry.path.endsWith('.css'));
  if (asset) paths.push(asset.path);
  if (phase === 'landing') { const demo = selected.find((entry) => entry.path.startsWith('demos/') && entry.path.endsWith('.html')); if (demo) paths.push(demo.path); }
  if (phase === 'docs') { paths.push('pagefind/pagefind.js'); if (!exact) throw new Error('Public docs checks require exact preservation proof'); }
  const check = async (entry, url, method = 'GET', status = 200) => retry(async () => {
    const response = await fetcher(url, { method, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(20000) });
    if (response.status !== status || !response.headers.get('x-served-by') || response.headers.get('content-type')?.toLowerCase() !== entry.contentType.toLowerCase()
        || response.headers.get('cache-control') !== entry.cacheControl) throw new Error(`Public status/CDN/content metadata mismatch: ${url}`);
    if (method === 'GET' && hash(Buffer.from(await response.arrayBuffer())) !== entry.sha256) throw new Error(`Public bytes mismatch: ${url}`);
    if (method === 'HEAD' && Number(response.headers.get('content-length')) !== entry.bytes) throw new Error(`Public HEAD length mismatch: ${url}`);
  }, retryOptions);
  const urlFor = (path) => config.origin + '/' + (path.endsWith('/index.html') ? path.slice(0, -10) : path === 'index.html' ? '' : path);
  for (const path of paths) { const entry = selected.find((entry) => entry.path === path); if (!entry) throw new Error(`Missing public probe: ${path}`); await check(entry, urlFor(path)); }
  if (phase === 'docs') {
    const exactIndex = exact.objects.find((entry) => entry.path.endsWith('/getting-started/index.html'));
    await check(exactIndex, urlFor(exactIndex.path));
    const cli = exact.objects.find((entry) => entry.path.endsWith('/reference/cli/index.html'));
    if (!cli) throw new Error('Missing exact CLI probe'); await check(cli, urlFor(cli.path), 'HEAD');
    const notFound = selected.find((entry) => entry.path === '404.html');
    await check(notFound, config.origin + '/web05-unknown-route/', 'GET', 404);
    await check(notFound, config.origin + '/v0.0.0-web05-missing/', 'GET', 404);
  }
  return { checked: paths.length, phase, artifactSha256: candidate.digest };
}
export async function deliver({ artifact, config, adapter, phase, npm = verifyNpm, tag = verifyReleaseTag, purge, publicCheck, retryOptions, mode = 'automatic', verifyOnly = false }) {
  validateConfig(config); const candidate = verifyArtifact(artifact), selected = selection(candidate, phase);
  productionSourceGate(candidate, config); purgeMode(mode);
  if (!selected.length) throw new Error('Empty deployment selection');
  // All gates and collision checks precede writes. Published exact trees remain read-only.
  if (phase === 'docs') await tag(candidate);
  const npmReport = phase === 'docs' ? await npm(candidate) : null;
  if (npmReport && (npmReport.artifactSha256 !== candidate.digest || npmReport.sourceCommit !== candidate.manifest.source.commit)) throw new Error('npm verification binding differs');
  const exact = phase === 'docs' ? await exactProof(candidate, config, adapter) : null;
  const key = (entry) => `${config.objectPrefix}/${entry.path}`;
  const receipts = { path: `deployments/website/${candidate.digest}/${phase}.json`, contentType: 'application/json; charset=utf-8', cacheControl: cache.immutable };
  const receiptBody = json({ schemaVersion: 'pulse.website-delivery.v1', artifactSha256: candidate.digest, websiteCommit: candidate.manifest.website.commit,
    sourceCommit: candidate.manifest.source.commit, releaseVersion: candidate.manifest.source.releaseVersion, phase, objects: selected, exact: exact ? { receiptPath: exact.receiptPath, receiptSha256: exact.receiptSha256 } : null });
  Object.assign(receipts, { bytes: receiptBody.length, sha256: hash(receiptBody) });
  const report = { schemaVersion: 'pulse.website-delivery-result.v1', artifactSha256: candidate.digest, phase, objectCount: selected.length, npmReport, verifyOnly,
    exact: exact ? { status: exact.pending ? 'first-publication' : 'preserved', objectCount: exact.objects.length, receiptPath: exact.receiptPath } : null };
  if (verifyOnly) {
    if (exact?.pending) throw new Error('Exact release has not been published; verification cannot write');
    if (!publicCheck) throw new Error('Verification-only requires public checks');
    for (const entry of [...selected, receipts]) if (!matches(await retry(() => adapter.read(key(entry)), retryOptions), entry)) throw new Error(`Stored delivery differs: ${entry.path}`);
    return finishPublication(report, { publicCheck: () => publicCheck(candidate, exact), retryOptions });
  }
  const firstPublication = exact?.pending ? [...exact.objects, exact.pending.entry].map(e => ({ ...e, cacheClass: 'immutable' })) : [];
  const immutable = [...firstPublication, ...selected.filter((entry) => entry.cacheClass === 'immutable'), receipts];
  // Detect every immutable byte OR metadata collision before any mutable write.
  for (const entry of immutable) {
    const stored = await retry(() => adapter.read(key(entry)), retryOptions);
    if (stored && !matches(stored, entry)) throw new Error(`Immutable collision: ${entry.path}`);
  }
  for (const entry of [...firstPublication, ...selected, receipts]) {
    const body = entry === receipts ? receiptBody : entry.path === exact?.pending?.entry.path ? exact.pending.body
      : readFileSync(join(artifact, firstPublication.includes(entry) ? 'exact' : 'site', entry.path));
    await retry(async () => {
      const stored = await adapter.read(key(entry));
      if ((entry.cacheClass === 'immutable' || entry === receipts) && stored && !matches(stored, entry)) throw new Error(`Immutable collision: ${entry.path}`);
      if (!matches(stored, entry)) await adapter.put(key(entry), body, entry);
      if (!matches(await adapter.read(key(entry)), entry)) throw new Error(`Storage verification failed: ${entry.path}`);
    }, retryOptions);
  }
  for (const entry of [...firstPublication, ...selected, receipts]) if (!matches(await retry(() => adapter.read(key(entry)), retryOptions), entry)) throw new Error(`Final storage verification failed: ${entry.path}`);
  // Upload success describes storage only. Live CSP/bytes are checked by the
  // explicit verify-only path, even when automatic purge was requested.
  return finishPublication(report, { mode, purge, retryOptions });
}

