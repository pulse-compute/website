import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { parseHtml, findAll, attribute, textContent, content } from '../tests/html.mjs';
import { docsNavigation } from './docs-navigation.mjs';
import { validateVersionLinks } from './version-links.mjs';
import { archivedAnchor } from './retired-anchors.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file) => JSON.parse(readFileSync(resolve(root, file), 'utf8'));
const receipt = read('.pulse-content/import-manifest.json');
const lock = read('source-lock.json');
const catalog = validateVersionLinks(read('src/data/version-links.json'), lock, receipt.versionCatalog);
if (receipt.mode === 'published') assert.ok(receipt.versionCatalog, 'Missing published version catalog provenance');
const policy = read('src/data/retired-anchors.json');
if (!process.env.PULSE_BASELINE) throw new Error('Set PULSE_BASELINE to the canonical WEB-00 published-beta7.json capture in a separate Pulse checkout');
const baseline = JSON.parse(readFileSync(resolve(process.env.PULSE_BASELINE), 'utf8'));
assert.equal(policy.publishedCommit, baseline.sourceCommit);
assert.equal(policy.archiveSegment, `v${baseline.releaseVersion}`);
assert.equal(policy.schemaVersion, 'pulse.website-retired-anchors.v1');
const sidebar = docsNavigation(receipt);
const expected = sidebar.flatMap((section) => section.items.map((item) => item.link)).sort();
const publicPages = receipt.pages.filter((page) => !page.hiddenInNavigation);
assert.equal(new Set(expected).size, publicPages.length);
assert.ok(existsSync(resolve(root, 'dist/pagefind/pagefind.js')), 'Search index absent');
const documents = new Map();
const ids = (node) => findAll(node, (node) => attribute(node, 'id') !== undefined).map((node) => attribute(node, 'id'));
for (const page of receipt.pages) {
  const document = parseHtml(readFileSync(resolve(root, 'dist', receipt.prefix, page.route, 'index.html'), 'utf8'));
  documents.set(page.route, document);
  const nav = findAll(document, (node) => attribute(node, 'id') === 'starlight__sidebar')[0];
  const links = findAll(nav, (node) => node.tagName === 'a').map((node) => attribute(node, 'href')).filter((href) => href?.startsWith(`/${receipt.prefix}/`)).sort();
  assert.deepEqual(links, expected, `${page.route}: incomplete or hidden navigation`);
  const body = findAll(document, (node) => attribute(node, 'data-pagefind-body') !== undefined);
  assert.equal(body.length, page.hiddenInSearch ? 0 : 1, `${page.route}: search eligibility`);
  assert.ok(textContent(document).includes(receipt.commit.slice(0, 12)), `${page.route}: source label`);
  assert.ok(textContent(document).includes(receipt.mode === 'published' ? `Published ${receipt.tag}` : 'Unreleased source preview'));
  const versionNav = findAll(document, (node) => attribute(node, 'aria-label') === 'Documentation versions')[0];
  const exact = findAll(versionNav, (node) => attribute(node, 'data-exact-page') !== undefined);
  assert.equal(exact.length, receipt.mode === 'published' ? 1 : 0);
  for (const entry of catalog.versions) assert.ok(findAll(versionNav, (node) => attribute(node, 'href') === `${catalog.origin}/${entry.segment}/`).length);
  if (page.hiddenInNavigation) assert.equal(findAll(document, (node) => ['prev', 'next'].includes(attribute(node, 'rel'))).length, 0, 'maintainer page must not join public pagination');
  assert.equal(new Set(ids(document)).size, ids(document).length, `${page.route}: duplicate IDs`);
}
const oldPages = new Map(baseline.pages.map((page) => [page.source, page]));
for (const entry of policy.entries) {
  const old = oldPages.get(entry.source);
  assert.equal(entry.route, old.route);
  assert.ok(entry.anchors.every((anchor) => old.anchors.includes(anchor)), 'Retirement has no original anchor');
  assert.equal(new Set(entry.anchors).size, entry.anchors.length);
  assert.ok(['section-retired', 'page-retired'].includes(entry.kind));
  if (receipt.mode !== 'published') {
    const document = documents.get(entry.route) || parseHtml(readFileSync(resolve(root, 'dist', receipt.prefix, entry.route, 'index.html'), 'utf8'));
    for (const anchor of entry.anchors) {
      assert.ok(ids(document).includes(anchor), `${entry.route}#${anchor}: missing retirement anchor`);
      assert.ok(findAll(document, (node) => attribute(node, 'href') === archivedAnchor(entry, anchor)).length, `${anchor}: explicit archive destination missing`);
    }
  }
}
if (receipt.mode === 'published') {
  assert.equal(receipt.commit, baseline.sourceCommit);
  for (const page of baseline.pages) assert.deepEqual(ids(content(documents.get(page.route))), page.anchors, `${page.route}: published anchor parity`);
} else {
  if (!process.env.PULSE_CURRENT_BASELINE) throw new Error('Preview checks require PULSE_CURRENT_BASELINE for explicit source-change coverage');
  const current = JSON.parse(readFileSync(resolve(process.env.PULSE_CURRENT_BASELINE), 'utf8'));
  assert.equal(current.sourceCommit, policy.comparisonCommit);
  for (const page of current.pages) {
    const document = documents.get(page.route); assert.ok(document, `${page.route}: missing current page`);
    const historical = policy.entries.find((entry) => entry.source === page.source)?.anchors || [];
    assert.deepEqual(ids(content(document)).filter((id) => !historical.includes(id)), page.anchors, `${page.route}: source-change parity`);
  }
  const currentSources = new Map(current.pages.map((page) => [page.source, page]));
  for (const old of baseline.pages) {
    const missing = old.anchors.filter((anchor) => !currentSources.get(old.source)?.anchors.includes(anchor));
    if (missing.length) assert.deepEqual(policy.entries.find((entry) => entry.source === old.source)?.anchors, missing, `${old.route}: unmapped source retirement`);
  }
  assert.equal(receipt.pages.length, current.pages.length, 'Preview source eligibility differs from current baseline');
}
console.log(`Verified docs UX: ${receipt.pages.length} pages, ${publicPages.length} public navigation/search pages, ${sidebar.length} sections, ${catalog.versions.length} exact-version links and ${policy.entries.reduce((sum, entry) => sum + entry.anchors.length, 0)} explicit retired-anchor decisions.`);
