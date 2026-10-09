import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// WEB-01's five-page scaffold, not the WEB-02 production importer.
const root = new URL('../', import.meta.url);
const lock = JSON.parse(readFileSync(new URL('source-lock.json', root), 'utf8'));
const fixture = JSON.parse(readFileSync(new URL('tests/fixtures/beta7.json', root), 'utf8'));
const source = resolve(process.env.PULSE_SOURCE_DIR || '.pulse-source');
const git = (...args) => execFileSync('git', ['-C', source, ...args], { encoding: 'utf8' }).trim();
const fail = (message) => { throw new Error(`WEB-01: ${message}`); };

if (lock.repository !== 'pulse-compute/pulse' || lock.schemaVersion !== 'pulse.website-source.v1'
    || lock.commit !== fixture.sourceCommit || lock.releaseVersion !== fixture.releaseVersion
    || lock.tag !== `v${lock.releaseVersion}`) fail('source lock does not match the bounded proof fixture');
let commit;
try { commit = git('rev-parse', 'HEAD'); }
catch { fail('provide a separate pinned checkout via PULSE_SOURCE_DIR; see the proof procedure linked in README'); }
if (commit !== lock.commit || git('rev-parse', `${lock.tag}^{commit}`) !== lock.commit) {
  fail('checkout HEAD and published tag must both match source-lock.json');
}
if (git('status', '--porcelain', '--untracked-files=no')) fail('tracked source inputs must be clean');
const manifest = JSON.parse(readFileSync(resolve(source, 'release/pulse-release-manifest.json'), 'utf8'));
if (manifest.releaseVersion !== lock.releaseVersion) fail('release manifest differs from source lock');
if (manifest.documentation.origin !== 'https://pulsecompute.io' || manifest.documentation.basePath !== '/') {
  fail('this proof only covers the existing public origin and root base path');
}

// Read and verify every input before replacing disposable output. Never run
// imported JavaScript, generators, package installation or lifecycle scripts.
const pages = fixture.pages.map((page) => {
  const markdown = readFileSync(resolve(source, page.source), 'utf8');
  const sha256 = createHash('sha256').update(markdown).digest('hex');
  if (sha256 !== page.sha256) fail(`source bytes differ from WEB-00: ${page.source}`);
  const title = /^#\s+(.+?)\s*#*\s*$/m.exec(markdown)?.[1]?.replace(/[`*_~]/g, '').trim();
  if (!title) fail(`missing source title: ${page.source}`);
  return { ...page, title, markdown };
});
const generated = new URL('../src/content/docs/', import.meta.url);
// Content caches can otherwise retain a previous plugin's rendered output when
// the Markdown bytes did not change. The bounded proof always starts fresh.
rmSync(new URL('../.astro/', import.meta.url), { recursive: true, force: true });
rmSync(generated, { recursive: true, force: true });
for (const page of pages) {
  const file = new URL(`latest/${page.route}index.md`, generated);
  mkdirSync(dirname(fileURLToPath(file)), { recursive: true });
  const frontmatter = [
    '---', `title: ${JSON.stringify(page.title)}`, `pulseSource: ${JSON.stringify(page.source)}`,
    `editUrl: ${JSON.stringify(`https://github.com/${lock.repository}/blob/${lock.commit}/${page.source}`)}`,
    '---', '',
  ].join('\n');
  writeFileSync(file, frontmatter + page.markdown);
}
const probe = readFileSync(new URL('../tests/fixtures/markdown.md', import.meta.url), 'utf8');
const probeFile = new URL('proof/markdown.md', generated);
mkdirSync(dirname(fileURLToPath(probeFile)), { recursive: true });
writeFileSync(probeFile, '---\ntitle: Markdown rendering probe\n---\n\n' + probe);
const output = new URL('../.pulse-content/', import.meta.url);
mkdirSync(output, { recursive: true });
writeFileSync(new URL('release.json', output), JSON.stringify({
  version: manifest.releaseVersion,
  origin: manifest.documentation.origin,
  exactVersion: manifest.documentation.version,
  sourceCommit: lock.commit,
}, null, 2) + '\n');
console.log(`Prepared ${pages.length} pinned pages and one labeled rendering fixture; source ${lock.commit}.`);
