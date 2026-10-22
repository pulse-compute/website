import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHtml, findAll, attribute, textContent, content } from '../tests/html.mjs';

import { validateBaselineIdentity } from './source-import.mjs';
import { sourceCodeBlocks } from './source-code-blocks.mjs';
const root = new URL('../', import.meta.url);
const originalProof = JSON.parse(readFileSync(new URL('tests/fixtures/beta7.json', root), 'utf8'));
const receipt = JSON.parse(readFileSync(new URL('.pulse-content/import-manifest.json', root)));
const baseline = JSON.parse(readFileSync(process.env.PULSE_BASELINE || process.env.PULSE_CURRENT_BASELINE || new URL('tests/fixtures/beta10-release-baseline.json', root), 'utf8'));
validateBaselineIdentity(receipt, baseline);
const fixture = { ...baseline, pages: originalProof.pages.map((page) => baseline.pages.find((current) => current.source === page.source)) };
assert.ok(fixture.pages.every(Boolean), 'Selected-release proof page missing');
const output = new URL('dist/', root);
const documents = new Map();
const readPage = (route) => parseHtml(readFileSync(new URL(`${route}index.html`, output), 'utf8'));
for (const page of fixture.pages) {
  const route = `${receipt.prefix}/${page.route}`;
  const document = readPage(route);
  const body = content(document);
  assert.ok(body, `${route}: Markdown content missing`);
  const ids = findAll(document, (node) => attribute(node, 'id') !== undefined).map((node) => attribute(node, 'id'));
  assert.equal(new Set(ids).size, ids.length, `${route}: duplicate DOM IDs`);
  const sourceIds = findAll(body, (node) => attribute(node, 'id') !== undefined && attribute(node, 'data-pulse-presentation-id') === undefined).map((node) => attribute(node, 'id'));
  const expectedIds = [...page.anchors];
  // Match full-site verification: example tabs reorder sections, retaining all IDs.
  if (page.source.startsWith('examples/')) { sourceIds.sort(); expectedIds.sort(); }
  assert.deepEqual(sourceIds, expectedIds, `${route}: content anchor parity differs from WEB-00`);
  assert.equal(findAll(document, (node) => node.tagName === 'h1').length, 1, `${route}: duplicate visible title`);
  const sourceText = readFileSync(new URL(`src/content/docs/${route}index.md`, root), 'utf8');
  const expectedCode = sourceCodeBlocks(page.source, sourceText);
  const actualCode = findAll(body, (node) => node.tagName === 'pre').map((node) => {
    const lines = findAll(node, (value) => attribute(value, 'class')?.split(' ').includes('ec-line'));
    return (lines.length ? lines.map((line) => textContent(line).replace(/\n$/, '')).join('\n') : textContent(node)).trimEnd();
  });
  assert.deepEqual(actualCode, expectedCode, `${route}: fenced code bytes were changed or lost`);
  const sourceLink = findAll(document, (node) => node.tagName === 'a' && attribute(node, 'href') ===
    `https://github.com/pulse-compute/pulse/blob/${fixture.sourceCommit}/${page.source}`);
  assert.ok(sourceLink.length, `${route}: pinned source link missing`);
  documents.set(`/${route}`, document);
}
documents.set('/', readPage(''));
const probe = readPage('proof/markdown/');
documents.set('/proof/markdown/', probe);
const body = content(probe);
const probeIds = findAll(body, (node) => attribute(node, 'id') !== undefined).map((node) => attribute(node, 'id'));
assert.deepEqual(probeIds, ['markdown-rendering-probe', 'nested-lists', 'table', 'fenced-code', 'repeated', 'repeated-1', 'stable-explicit-id', 'standalone-anchor', 'a-b-ctxfetch']);
assert.equal(findAll(body, (node) => node.tagName === 'table').length, 1);
assert.equal(findAll(body, (node) => node.tagName === 'tbody')[0].childNodes.filter((node) => node.tagName === 'tr').length, 2);
assert.ok(findAll(body, (node) => node.tagName === 'ul' && node.parentNode?.tagName === 'li' && node.parentNode.parentNode?.tagName === 'ul').length, 'third-level nested list lost');
assert.equal(findAll(body, (node) => node.tagName === 'pre').flatMap((pre) => findAll(pre, (node) => node.tagName === 'script')).length, 0, 'fenced code was executed as markup');
assert.equal(findAll(body, (node) => node.tagName === 'script' && textContent(node).includes('never execute me')).length, 0);
assert.ok(textContent(body).includes("const text = '<script>never execute me</script>';"), 'fenced code escaping differs');
assert.ok(findAll(probe, (node) => node.tagName === 'a' && attribute(node, 'href') === '#stable-explicit-id').length >= 2, 'explicit ID absent from table of contents');

let localLinks = 0;
for (const [route, document] of documents) {
  for (const node of findAll(document, (value) => value.tagName === 'a' || ['script', 'link', 'img'].includes(value.tagName))) {
    const target = attribute(node, node.tagName === 'a' || node.tagName === 'link' ? 'href' : 'src');
    if (!target || /^(?:https?:|mailto:|data:|tel:|\/\/)/.test(target)) continue;
    const url = new URL(target, `https://proof.invalid${route}`);
    const file = resolve(fileURLToPath(output), '.' + url.pathname, url.pathname.endsWith('/') ? 'index.html' : '');
    assert.ok(existsSync(file), `${route}: broken local link or asset ${target}`);
    if (node.tagName === 'a' && url.hash) {
      const destination = documents.get(url.pathname) || (existsSync(file) && file.endsWith('.html') ? parseHtml(readFileSync(file, 'utf8')) : null);
      assert.ok(destination, `${route}: missing fragment target page ${target}`);
      assert.ok(findAll(destination, (value) => attribute(value, 'id') === decodeURIComponent(url.hash.slice(1))).length, `${route}: missing fragment ${target}`);
    }
    localLinks++;
  }
}
console.log(`Verified five-page selected-release oracle, ${fixture.pages.reduce((count, page) => count + page.anchors.length, 0)} anchors, Markdown structure and ${localLinks} links/assets.`);
