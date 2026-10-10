import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { hash, json, object, verifyArtifact } from '../../scripts/artifact.mjs';
const sha = 'a'.repeat(40), sourceSha = 'b'.repeat(40);
export function artifactFixture(t) {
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
  return { root, artifact, candidate: verifyArtifact(artifact) };
}
