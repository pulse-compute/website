import assert from 'node:assert/strict';
import { assertExternalHtml } from './external-assets.mjs';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHtml, findAll, attribute, textContent } from '../tests/html.mjs';
import { sha256 } from './source-import.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const landing = JSON.parse(readFileSync(resolve(root, '.pulse-content/landing.json')));
const demos = JSON.parse(readFileSync(resolve(root, 'src/data/demo-assets.json')));
const html = readFileSync(resolve(root, 'dist/index.html'), 'utf8');
const document = parseHtml(html);
const byId = (id) => findAll(document, (node) => attribute(node, 'id') === id)[0];
assert.ok(Buffer.byteLength(html) < 40_000, 'Landing must not embed the report/screenshots');
assert.ok(!html.includes('base64,') && !html.includes('srcdoc='));
assert.equal(findAll(document, (node) => node.tagName === 'h1').length, 1);
const ids = findAll(document, (node) => attribute(node, 'id')).map((node) => attribute(node, 'id'));
assert.equal(new Set(ids).size, ids.length, 'Duplicate landing IDs');
for (const id of ['report', 'report-stage', 'compare-stage', 'development', 'get-started']) assert.ok(byId(id), `${id}: section missing`);
assert.equal(attribute(byId('compare-stage'), 'hidden'), undefined, 'Compare must remain readable without JS');
assert.equal(findAll(byId('compare-stage'), (node) => node.tagName === 'details').length, 5);
assert.ok(textContent(byId('compare-stage')).includes('Sample comparison'));
assert.ok(!textContent(document).includes('CONCEPT') && !textContent(document).includes('UI concept'));
assert.deepEqual(findAll(byId('hero-heading'), node => node.tagName === 'span').map(textContent), ['Build what you intend.', 'Know what will run.', 'Ship with evidence.']);
const primary = findAll(document, node => attribute(node, 'aria-label') === 'Primary')[0];
assert.ok(findAll(primary, node => node.tagName === 'a').some(node => textContent(node) === 'Examples' && attribute(node, 'href') === `/${landing.prefix}/examples/`));
assert.ok(!textContent(primary).includes('Report'));
assert.ok(findAll(document, node => attribute(node, 'class') === 'mobile-docs' && attribute(node, 'href') === `/${landing.prefix}/getting-started/`).length === 1);
assert.ok(textContent(document).includes('Illustrative data, not measured production results'));
assert.ok(textContent(document).includes('Chat App'));
assert.doesNotMatch(textContent(document), /\bARC\b/, 'Legacy application name in homepage copy');
const editorCode = findAll(document, (node) => node.tagName === 'pre')[0];
assert.equal(textContent(editorCode), landing.example.code, 'Canonical handler bytes changed');
assert.ok(findAll(editorCode, node => node.tagName === 'span' && attribute(node, 'class')?.includes('syntax-')).length > 5, 'TypeScript syntax token classes missing');
assert.equal(findAll(editorCode, node => attribute(node, 'style')).length, 0, 'Syntax tokens must use external CSS');
const frame = byId('report-frame');
assert.equal(attribute(frame, 'src'), undefined); assert.equal(attribute(frame, 'srcdoc'), undefined);
assert.equal(attribute(frame, 'sandbox'), 'allow-scripts allow-downloads');
assert.ok(frame.attrs.some((attr) => attr.name === 'hidden'));
assert.equal(byId('report-modal').tagName, 'dialog');
const picture = findAll(document, (node) => node.tagName === 'picture')[0];
assert.ok(picture); assert.equal(attribute(findAll(picture, (node) => node.tagName === 'img')[0], 'loading'), 'lazy');
if (landing.mode === 'published') {
  assert.equal(textContent(byId('install-command')), landing.installCommand);
  assert.ok(textContent(document).includes(landing.versionLabel));
} else {
  assert.equal(byId('install-command'), undefined); assert.equal(byId('copy-command'), undefined);
  assert.ok(textContent(document).includes('Unreleased preview'));
  assert.ok(textContent(document).includes('Install the CLI from the published quickstart.'));
}
for (const asset of demos.assets) {
  assert.equal(sha256(readFileSync(resolve(root, 'public', '.' + asset.path))), asset.sha256);
  assert.equal(sha256(readFileSync(resolve(root, 'dist', '.' + asset.path))), asset.sha256);
  assert.equal(statSync(resolve(root, 'dist', '.' + asset.path)).size, asset.bytes);
  assert.ok(asset.path.includes(asset.sha256.slice(0, 12)), 'Demo asset must have a content-derived name');
}
const report = demos.assets.find((asset) => asset.role === 'arc-report');
assert.equal(attribute(frame, 'data-src'), report.path);
const reportHtml = readFileSync(resolve(root, 'public', '.' + report.path), 'utf8');
const bridge = readFileSync(resolve(root, 'src/scripts/report-escape.js'), 'utf8');
assertExternalHtml(reportHtml);
const bridgePath = `/_astro/inline-${sha256(bridge)}.js`;
assert.ok(reportHtml.includes(`src="${bridgePath}"`), 'Stale sandbox bridge');
assert.equal(readFileSync(resolve(root, 'dist', '.' + bridgePath), 'utf8'), bridge);
assert.equal(sha256(/<script id="pulse-report-data"[^>]*>(.*?)<\/script>/s.exec(reportHtml)[1]), report.dataSha256, 'Fixture data changed');
const originalReport = readFileSync(resolve(root, 'tests/fixtures/demo/arc-report-769a1e5d7f92.html'), 'utf8');
assert.equal(/<script id="pulse-report-data"[^>]*>(.*?)<\/script>/s.exec(reportHtml)[1],
  /<script id="pulse-report-data"[^>]*>(.*?)<\/script>/s.exec(originalReport)[1], 'Copy refresh must preserve raw evidence bytes');
console.log(`Verified ${Buffer.byteLength(html)}-byte landing, release-bound code/command, five labeled changes and ${demos.assets.length} separate hash-verified fixture assets (${landing.mode}).`);
