import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, lstatSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readImport, validateLock } from './source-import.mjs';
export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const json = (value) => Buffer.from(JSON.stringify(value, null, 2) + '\n');
export const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
export function safePath(path) {
  if (typeof path !== 'string' || !path || !/^[A-Za-z0-9_./-]+$/.test(path)
      || path.split('/').some((part) => !part || part === '.' || part === '..')) throw new Error(`Unsafe path: ${path}`);
  return path;
}
export function files(root) {
  if (!lstatSync(root).isDirectory() || lstatSync(root).isSymbolicLink()) throw new Error('Expected regular directory');
  const walk = (prefix) => readdirSync(join(root, prefix)).sort().flatMap((name) => {
    const path = prefix ? `${prefix}/${name}` : name; safePath(path);
    const stat = lstatSync(join(root, path));
    if (stat.isSymbolicLink()) throw new Error(`Symlink: ${path}`);
    if (stat.isDirectory()) return walk(path);
    if (!stat.isFile()) throw new Error(`Non-file: ${path}`);
    return [path];
  });
  return walk('').sort();
}
export const cache = { immutable: 'public, max-age=31536000, immutable', mutable: 'public, max-age=60, stale-while-revalidate=300', notFound: 'public, max-age=60' };
export function contentType(path) {
  return ({ '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8' })[extname(path)] || 'application/octet-stream';
}
export function policy(path) {
  safePath(path);
  if (path.startsWith('_astro/') || /^demos\/.+-[a-f0-9]{12}\.(html|png)$/.test(path)) return { phases: ['landing', 'docs'], cacheClass: 'immutable' };
  if (path === 'favicon.svg') return { phases: ['landing', 'docs'], cacheClass: 'mutable' };
  if (path === 'index.html') return { phases: ['landing'], cacheClass: 'mutable' };
  if (path === '404.html') return { phases: ['docs'], cacheClass: 'notFound' };
  if (path.startsWith('latest/') || path.startsWith('pagefind/') || ['versions.json', 'website-manifest.json'].includes(path)) return { phases: ['docs'], cacheClass: 'mutable' };
  throw new Error(`Unapproved deployment path: ${path}`);
}
export function object(path, bytes) {
  const { phases, cacheClass } = policy(path);
  return { path, phases, cacheClass, contentType: contentType(path), cacheControl: cache[cacheClass], bytes: bytes.length, sha256: hash(bytes) };
}
export function exactObject(path, bytes, tag) {
  safePath(path);
  if (!/^v\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(tag) || !path.startsWith(`${tag}/`)) throw new Error('Exact snapshot outside selected release');
  return { path, bytes: bytes.length, sha256: hash(bytes), contentType: contentType(path), cacheControl: cache.immutable };
}
export async function seal({ root, output, source, production = false, build = null }) {
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();
  if (git('status', '--porcelain', '--untracked-files=normal')) throw new Error('Seal requires a clean website checkout');
  const lockBytes = readFileSync(join(root, 'source-lock.json')), lock = JSON.parse(lockBytes);
  const imported = readImport({ source, lock, lockBytes: lockBytes.toString() });
  const receipt = readJson(join(root, '.pulse-content/import-manifest.json'));
  if (JSON.stringify(receipt) !== JSON.stringify(imported.receipt)) throw new Error('Generated import receipt differs from selected source');
  if (receipt.mode !== 'published' || receipt.prefix !== 'latest') throw new Error('Only published source can be sealed for delivery');
  if (existsSync(output)) throw new Error('Artifact output already exists; choose a fresh directory');
  const put = (path, bytes) => { mkdirSync(dirname(join(output, path)), { recursive: true }); writeFileSync(join(output, path), bytes); };
  const selected = files(join(root, 'dist')).filter((path) => !path.startsWith('proof/'));
  for (const path of selected) { policy(path); put(`site/${path}`, readFileSync(join(root, 'dist', path))); }
  for (const path of ['index.html', 'latest/index.html', 'latest/getting-started/index.html', '404.html', 'pagefind/pagefind.js']) {
    if (!selected.includes(path)) throw new Error(`Missing required output: ${path}`);
  }
  for (const path of ['index.html', 'latest/index.html']) {
    const html = readFileSync(join(output, 'site', path), 'utf8');
    if (production === /name="robots" content="noindex, nofollow"/.test(html)) throw new Error('Rendered robots policy differs from artifact build mode');
  }
  const sourceBlob = (path) => execFileSync('git', ['-C', source, 'show', `${lock.commit}:${path}`], { maxBuffer: 8 * 1024 * 1024 });
  const versions = sourceBlob('release/documentation-versions.json');
  if (hash(versions) !== receipt.versionCatalog.sha256) throw new Error('Version catalog provenance mismatch');
  // Keep the established versions schema byte-for-byte. Legacy site/public-site
  // manifests remain untouched in storage until the WEB-06 consumer audit.
  put('site/versions.json', versions);
  put('site/website-manifest.json', json({ schemaVersion: 'pulse.website-site.v1', releaseVersion: lock.releaseVersion,
    sourceCommit: lock.commit, websiteCommit: git('rev-parse', 'HEAD'), pages: receipt.pages, assets: receipt.assets,
    routeAliases: receipt.routeAliases, versions: receipt.versionCatalog.versions }));
  const releaseBytes = sourceBlob('release/pulse-release-manifest.json');
  const release = JSON.parse(releaseBytes);
  put('package-facts.json', json(release.packages.map((entry) => {
    const bytes = sourceBlob(`${entry.dir}/package.json`), pkg = JSON.parse(bytes);
    if (pkg.name !== entry.name || pkg.version !== entry.version) throw new Error('Source package facts mismatch');
    return { name: pkg.name, version: pkg.version, source: `${entry.dir}/package.json`, sourceSha256: hash(bytes),
      dependencies: pkg.dependencies || {}, optionalDependencies: pkg.optionalDependencies || {}, peerDependencies: pkg.peerDependencies || {} };
  })));
  put('source-lock.json', lockBytes); put('import-manifest.json', json(receipt)); put('release-manifest.json', releaseBytes);
  const { buildExactSnapshot } = await import('./exact-snapshot.mjs');
  buildExactSnapshot({ root, output: join(output, 'exact'), tag: lock.tag, releaseBytes, websiteCommit: git('rev-parse', 'HEAD'), sourceCommit: lock.commit, files, json });
  const exactObjects = files(join(output, 'exact')).map(path => exactObject(path, readFileSync(join(output, 'exact', path)), lock.tag));
  const scripts = new Set(), styles = new Set();
  for (const path of files(output).filter((path) => path.endsWith('.html'))) {
    const html = readFileSync(join(output, path), 'utf8');
    for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) if (!/\bsrc\s*=/.test(match[1]) && match[2]) scripts.add(`'sha256-${createHash('sha256').update(match[2]).digest('base64')}'`);
    for (const match of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) styles.add(`'sha256-${createHash('sha256').update(match[1]).digest('base64')}'`);
  }
  const csp = `default-src 'self'; img-src 'self' data:; script-src 'self' 'wasm-unsafe-eval' ${[...scripts].sort().join(' ')}; style-src 'self' ${[...styles].sort().join(' ')}; style-src-attr 'unsafe-inline'; connect-src 'self'; font-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'`;
  put('response-policy.json', json({ schemaVersion: 'pulse.website-response-policy.v1', contentSecurityPolicy: csp, demoContentSecurityPolicy: csp.replace("frame-ancestors 'none'", "frame-ancestors 'self'") }));
  const inputs = ['source-lock.json', 'package-lock.json', 'deployment.json'].map((path) => ({ path, sha256: hash(readFileSync(join(root, path))) }));
  const entries = files(join(output, 'site')).map((path) => object(path, readFileSync(join(output, 'site', path))));
  const evidence = ['source-lock.json', 'import-manifest.json', 'release-manifest.json', 'response-policy.json', 'package-facts.json'].map((path) => ({ path, sha256: hash(readFileSync(join(output, path))) }));
  put('artifact.json', json({ schemaVersion: 'pulse.website-artifact.v1', website: { repository: 'pulse-compute/website', commit: git('rev-parse', 'HEAD'), tree: git('rev-parse', 'HEAD^{tree}') },
    source: { ...lock, tree: receipt.tree }, production, build, runtime: { node: process.version }, inputs, evidence, exactObjects, objects: entries }));
  return verifyArtifact(output);
}
export function verifyArtifact(root, expected = {}) {
  files(root);
  const bytes = readFileSync(join(root, 'artifact.json')), manifest = JSON.parse(bytes);
  if (manifest.schemaVersion !== 'pulse.website-artifact.v1' || manifest.website?.repository !== 'pulse-compute/website'
      || !/^[a-f0-9]{40}$/.test(manifest.website?.commit) || !/^[a-f0-9]{40}$/.test(manifest.website?.tree)
      || manifest.source?.repository !== 'pulse-compute/pulse' || !/^[a-f0-9]{40}$/.test(manifest.source?.commit)
      || !/^[a-f0-9]{40}$/.test(manifest.source?.tree) || manifest.source.tag !== `v${manifest.source.releaseVersion}`
      || !Array.isArray(manifest.objects) || !manifest.objects.length || typeof manifest.production !== 'boolean') throw new Error('Invalid artifact identity');
  if (expected.digest && hash(bytes) !== expected.digest) throw new Error('Artifact digest differs from reviewed selection');
  if (expected.commit && manifest.website.commit !== expected.commit) throw new Error('Artifact website commit mismatch');
  if (expected.build && JSON.stringify(manifest.build) !== JSON.stringify(expected.build)) throw new Error('Artifact run/attempt mismatch');
  const paths = ['artifact.json'];
  for (const entry of manifest.objects) {
    safePath(entry.path); paths.push(`site/${entry.path}`);
    const actual = object(entry.path, readFileSync(join(root, 'site', entry.path)));
    if (JSON.stringify(actual) !== JSON.stringify(entry)) throw new Error(`Object bytes/metadata mismatch: ${entry.path}`);
  }
  if (manifest.exactObjects !== undefined) {
    if (!Array.isArray(manifest.exactObjects) || !manifest.exactObjects.length) throw new Error('Invalid exact snapshot inventory');
    for (const entry of manifest.exactObjects) {
      paths.push(`exact/${safePath(entry.path)}`);
      if (JSON.stringify(exactObject(entry.path, readFileSync(join(root, 'exact', entry.path)), manifest.source.tag)) !== JSON.stringify(entry)) throw new Error(`Exact snapshot bytes/metadata mismatch: ${entry.path}`);
    }
    for (const name of ['index.html', 'getting-started/index.html', 'reference/cli/index.html', 'release-manifest.json', 'site-version-manifest.json', 'pagefind/pagefind.js', 'favicon.svg']) {
      if (!manifest.exactObjects.some(e => e.path === `${manifest.source.tag}/${name}`)) throw new Error(`Missing exact snapshot object: ${name}`);
    }
  }
  if (JSON.stringify(manifest.evidence?.map((entry) => entry.path)) !== JSON.stringify(['source-lock.json', 'import-manifest.json', 'release-manifest.json', 'response-policy.json', 'package-facts.json'])) throw new Error('Incomplete artifact evidence');
  for (const entry of manifest.evidence) {
    safePath(entry.path); paths.push(entry.path);
    if (hash(readFileSync(join(root, entry.path))) !== entry.sha256) throw new Error(`Evidence mismatch: ${entry.path}`);
  }
  if (new Set(paths).size !== paths.length || JSON.stringify([...paths].sort()) !== JSON.stringify(files(root))) throw new Error('Artifact contains missing, duplicate or unsealed files');
  const lock = validateLock(readJson(join(root, 'source-lock.json'))), imported = readJson(join(root, 'import-manifest.json')), release = readJson(join(root, 'release-manifest.json'));
  if (lock.commit !== manifest.source.commit || lock.tag !== manifest.source.tag || lock.releaseVersion !== manifest.source.releaseVersion
      || imported.commit !== lock.commit || imported.tree !== manifest.source.tree || imported.resolvedTag !== lock.commit || imported.mode !== 'published'
      || hash(readFileSync(join(root, 'source-lock.json'))) !== imported.lockSha256
      || hash(readFileSync(join(root, 'release-manifest.json'))) !== imported.manifest.sha256
      || release.releaseVersion !== lock.releaseVersion || release.documentation?.origin !== 'https://pulsecompute.io' || release.documentation?.basePath !== '/') throw new Error('Artifact source binding mismatch');
  const packageFacts = readJson(join(root, 'package-facts.json'));
  if (!Array.isArray(packageFacts) || JSON.stringify(packageFacts.map(({ name, version }) => ({ name, version }))) !== JSON.stringify(release.packages?.map(({ name, version }) => ({ name, version })))) throw new Error('Incomplete source package facts');
  for (const path of ['index.html', 'latest/index.html', '404.html', 'versions.json', 'website-manifest.json', 'pagefind/pagefind.js']) if (!manifest.objects.some((entry) => entry.path === path)) throw new Error(`Missing required artifact object: ${path}`);
  return { root, manifest, digest: hash(bytes), release, packageFacts };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const action = process.argv[2];
  const build = process.env.GITHUB_RUN_ID ? { runId: Number(process.env.GITHUB_RUN_ID), attempt: Number(process.env.GITHUB_RUN_ATTEMPT), event: process.env.GITHUB_EVENT_NAME } : null;
  const result = action === 'seal' ? await seal({ root, output: resolve(process.argv[3] || '.pulse-site-artifact'), source: resolve(process.env.PULSE_SOURCE_DIR || '.pulse-source'), production: process.env.PULSE_SITE_PRODUCTION === '1', build })
    : action === 'verify' ? verifyArtifact(resolve(process.argv[3] || '.pulse-site-artifact')) : (() => { throw new Error('Use seal or verify [directory]'); })();
  console.log(JSON.stringify({ digest: result.digest, commit: result.manifest.website.commit, objects: result.manifest.objects.length }));
}
