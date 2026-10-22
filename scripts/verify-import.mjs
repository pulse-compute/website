import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256, validateBaselineIdentity } from './source-import.mjs';
import { policy, validatePreviewRetirementPolicy } from './retired-anchors.mjs';
import { sourceCodeBlocks } from './source-code-blocks.mjs';
import { parseHtml, findAll, attribute, textContent, content } from '../tests/html.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const receipt = JSON.parse(readFileSync(resolve(root, '.pulse-content/import-manifest.json')));
validatePreviewRetirementPolicy(receipt);
assert.equal(receipt.lockSha256, sha256(readFileSync(resolve(root, 'source-lock.json'))), 'Source lock bytes differ from import provenance');
const demos = JSON.parse(readFileSync(resolve(root, 'src/data/demo-assets.json')));
const exampleReports = JSON.parse(readFileSync(resolve(root, '.pulse-content/example-reports.json')));
const dist = resolve(root, 'dist');
const documents = new Map();
const idsOf = (node) => findAll(node, (n) => attribute(n, 'id') !== undefined).map((n) => attribute(n, 'id'));
let anchors = 0, links = 0, codeBlocks = 0;
for (const page of receipt.pages) {
  const route = `/${receipt.prefix}/${page.route}`;
  const document = parseHtml(readFileSync(resolve(dist, '.' + route, 'index.html'), 'utf8'));
  const body = content(document);
  assert.ok(body, route);
  assert.equal(new Set(idsOf(document)).size, idsOf(document).length, `${route}: duplicate IDs`);
  assert.equal(findAll(document, (n) => n.tagName === 'h1').length, 1, `${route}: duplicate visible title`);
  const source = readFileSync(resolve(root, 'src/content/docs', '.' + route, 'index.md'), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '');
  assert.equal(sha256(source), page.sha256, `${route}: Markdown bytes changed`);
  const expectedCode = sourceCodeBlocks(page.source, source);
  const actualCode = findAll(body, (n) => n.tagName === 'pre').map((node) => {
    const lines = findAll(node, (n) => attribute(n, 'class')?.split(' ').includes('ec-line'));
    return (lines.length ? lines.map((line) => textContent(line).replace(/\n$/, '')).join('\n') : textContent(node)).trimEnd();
  });
  assert.deepEqual(actualCode, expectedCode, `${route}: fenced code changed`);
  assert.ok(findAll(document, (n) => n.tagName === 'a' && attribute(n, 'href') === `https://github.com/${receipt.repository}/blob/${receipt.commit}/${page.source}`).length, `${route}: pinned source link missing`);
  if (receipt.mode === 'unreleased-preview') assert.ok(textContent(document).includes('Unreleased source preview'), `${route}: preview label missing`);
  anchors += idsOf(body).length; codeBlocks += expectedCode.length;
  documents.set(route, document);
}
for (const asset of receipt.assets) assert.equal(sha256(readFileSync(resolve(dist, receipt.prefix, asset.route))), asset.sha256, `${asset.route}: asset bytes changed`);
for (const [from, to] of Object.entries(receipt.routeAliases)) {
  const route = `/${receipt.prefix}/${from}`;
  const document = parseHtml(readFileSync(resolve(dist, '.' + route, 'index.html'), 'utf8'));
  assert.ok(findAll(document, (n) => attribute(n, 'id') === 'destination' && attribute(n, 'href') === `/${receipt.prefix}/${to}`).length, `${route}: alias fallback missing`);
  documents.set(route, document);
}
for (const route of ['/', '/proof/markdown/']) documents.set(route, parseHtml(readFileSync(resolve(dist, '.' + route, 'index.html'), 'utf8')));
for (const [route, document] of documents) {
  for (const node of findAll(document, (n) => ['a', 'script', 'link', 'img'].includes(n.tagName))) {
    const target = attribute(node, ['a', 'link'].includes(node.tagName) ? 'href' : 'src');
    if (!target || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target)) continue;
    const url = new URL(target, `https://proof.invalid${route}`);
    const file = resolve(dist, '.' + url.pathname, url.pathname.endsWith('/') ? 'index.html' : '');
    assert.ok(existsSync(file), `${route}: broken local link ${target}`);
    if (node.tagName === 'a' && url.hash && documents.has(url.pathname)) {
      assert.ok(idsOf(documents.get(url.pathname)).includes(decodeURIComponent(url.hash.slice(1))), `${route}: broken local fragment ${target}`);
    }
    links++;
  }
}
const html = [];
function scan(dir, prefix = '') {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) scan(resolve(dir, entry.name), prefix + entry.name + '/');
    else if (entry.name.endsWith('.html')) html.push(prefix + entry.name);
  }
}
scan(dist);
for (const asset of demos.assets) assert.equal(sha256(readFileSync(resolve(dist, '.' + asset.path))), asset.sha256, `${asset.path}: fixture bytes changed`);
for (const report of exampleReports.reports) assert.equal(sha256(readFileSync(resolve(dist, '.' + report.path))), report.viewerSha256, `${report.path}: viewer bytes changed`);
assert.deepEqual(html.sort(), ['index.html', '404.html', 'proof/markdown/index.html', ...demos.assets.filter((a) => a.path.endsWith('.html')).map((a) => a.path.slice(1)), ...exampleReports.reports.map(r => r.path.slice(1)), ...receipt.pages.map((p) => `${receipt.prefix}/${p.route}index.html`), ...Object.keys(receipt.routeAliases).map((r) => `${receipt.prefix}/${r}index.html`)].sort(), 'Unexpected pages or exact-version output');
if (receipt.mode === 'published' || process.env.PULSE_BASELINE) {
  const baseline = JSON.parse(readFileSync(resolve(process.env.PULSE_BASELINE || resolve(root, 'tests/fixtures/beta10-release-baseline.json')), 'utf8'));
  validateBaselineIdentity(receipt, baseline);
  const projection = (pages) => pages.map(({ source, route, sha256, hiddenInNavigation, hiddenInSearch }) => ({ source, route, sha256, hiddenInNavigation, hiddenInSearch })).sort((a,b) => a.source.localeCompare(b.source));
  assert.deepEqual(projection(receipt.pages), projection(baseline.pages), 'Source coverage, routes or visibility differs from WEB-00');
  assert.deepEqual(receipt.assets.map(({ source, route, sha256 }) => ({ source, route, sha256 })), baseline.sourceAssets.map(({ source, route, sha256 }) => ({ source, route, sha256 })).sort((a,b) => a.source.localeCompare(b.source)));
  assert.deepEqual(receipt.sourceAliases, baseline.sourceAliases);
  assert.deepEqual(receipt.routeAliases, Object.fromEntries(baseline.routeAliases.map(({route,target}) => [route,target])));
  for (const page of baseline.pages) {
    const historical = policy.entries.find((entry) => entry.source === page.source)?.anchors.filter((anchor) => !page.anchors.includes(anchor)) || [];
    const actualAnchors = findAll(content(documents.get(`/${receipt.prefix}/${page.route}`)), n => attribute(n, 'id') !== undefined && attribute(n, 'data-pulse-presentation-id') === undefined).map(n => attribute(n, 'id'));
    const expectedAnchors = [...page.anchors, ...historical];
    // These presentations reorder sections but must retain the exact anchor set.
    if (page.source === 'docs/reference/environment.md' || page.source.startsWith('examples/')) { actualAnchors.sort(); expectedAnchors.sort(); }
    assert.deepEqual(actualAnchors, expectedAnchors, `${page.source}: source and explicit historical anchor parity`);
  }
}
console.log(`Verified ${receipt.pages.length} pages, ${anchors} anchors, ${receipt.assets.length} byte-identical assets, ${codeBlocks} code blocks, ${links} local links; no exact-version output.`);
