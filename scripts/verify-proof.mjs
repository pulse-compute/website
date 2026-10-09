import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHtml, findAll, attribute, textContent, content } from '../tests/html.mjs';

const root = new URL('../', import.meta.url);
const fixture = JSON.parse(readFileSync(new URL('tests/fixtures/beta7.json', root), 'utf8'));
const output = new URL('dist/', root);
const documents = new Map();
const readPage = (route) => parseHtml(readFileSync(new URL(`${route}index.html`, output), 'utf8'));
for (const page of fixture.pages) {
  const route = `latest/${page.route}`;
  const document = readPage(route);
  const body = content(document);
  assert.ok(body, `${route}: Markdown content missing`);
  const ids = findAll(document, (node) => attribute(node, 'id') !== undefined).map((node) => attribute(node, 'id'));
  assert.equal(new Set(ids).size, ids.length, `${route}: duplicate DOM IDs`);
  const sourceIds = findAll(body, (node) => attribute(node, 'id') !== undefined).map((node) => attribute(node, 'id'));
  assert.deepEqual(sourceIds, page.anchors, `${route}: content anchor parity differs from WEB-00`);
  assert.equal(findAll(document, (node) => node.tagName === 'h1').length, 1, `${route}: duplicate visible title`);
  const sourceText = readFileSync(new URL(`src/content/docs/${route}index.md`, root), 'utf8');
  const expectedCode = [...sourceText.matchAll(/^```[^\n]*\n([\s\S]*?)^```/gm)].map((match) => match[1].trimEnd());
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
      const destination = documents.get(url.pathname);
      assert.ok(destination, `${route}: missing fragment target page ${target}`);
      assert.ok(findAll(destination, (value) => attribute(value, 'id') === decodeURIComponent(url.hash.slice(1))).length, `${route}: missing fragment ${target}`);
    }
    localLinks++;
  }
}
const htmlPaths = [];
function scan(directory, prefix = '') {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) scan(new URL(`${entry.name}/`, directory), `${prefix}${entry.name}/`);
    else if (entry.name.endsWith('.html')) htmlPaths.push(prefix + entry.name);
  }
}
scan(output);
assert.deepEqual(htmlPaths.sort(), [
  'index.html', '404.html', 'proof/markdown/index.html',
  ...fixture.pages.map((page) => `latest/${page.route}index.html`),
].sort(), 'proof must not emit exact-version or extra source pages');
console.log(`Verified ${fixture.pages.length} legacy routes, ${fixture.pages.reduce((sum, page) => sum + page.anchors.length, 0)} captured anchors, all fenced code, rendering fixture and ${localLinks} local links/assets.`);
