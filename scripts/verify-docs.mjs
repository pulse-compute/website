import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { parseHtml, findAll, attribute, textContent, content } from '../tests/html.mjs';
import { docsNavigation, isSidebarPage } from './docs-navigation.mjs';
import { validateVersionLinks } from './version-links.mjs';
import { validateBaselineIdentity } from './source-import.mjs';
import { archivedAnchor, policy, validatePreviewRetirementPolicy } from './retired-anchors.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file) => JSON.parse(readFileSync(resolve(root, file), 'utf8'));
const receipt = read('.pulse-content/import-manifest.json');
const lock = read('source-lock.json');
const catalog = validateVersionLinks(read('src/data/version-links.json'), lock, receipt.versionCatalog);
if (receipt.mode === 'published') assert.ok(receipt.versionCatalog, 'Missing published version catalog provenance');
validatePreviewRetirementPolicy(receipt);
const baseline = read(process.env.PULSE_BASELINE || 'tests/fixtures/beta10-release-baseline.json');
const history = read('tests/fixtures/beta7-anchors.json');
assert.equal(policy.publishedCommit, history.sourceCommit);
assert.equal(policy.archiveSegment, `v${history.releaseVersion}`);
assert.equal(policy.schemaVersion, 'pulse.website-retired-anchors.v1');
const sidebar = docsNavigation(receipt);
const expected = sidebar.flatMap((section) => section.items.map((item) => item.link)).sort();
const publicPages = receipt.pages.filter(isSidebarPage);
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
  if (!isSidebarPage(page)) assert.equal(findAll(document, (node) => ['prev', 'next'].includes(attribute(node, 'rel'))).length, 0, 'omitted page must not join sidebar pagination');
  assert.equal(new Set(ids(document)).size, ids(document).length, `${page.route}: duplicate IDs`);
}
const oldPages = new Map(history.pages.map((page) => [page.source, page]));
for (const entry of policy.entries) {
  const old = oldPages.get(entry.source);
  assert.equal(entry.route, old.route);
  assert.ok(entry.anchors.every((anchor) => old.anchors.includes(anchor)), 'Retirement has no original anchor');
  assert.equal(new Set(entry.anchors).size, entry.anchors.length);
  assert.ok(['section-retired', 'page-retired'].includes(entry.kind));
  if (receipt.commit !== history.sourceCommit) {
    const document = documents.get(entry.route) || parseHtml(readFileSync(resolve(root, 'dist', receipt.prefix, entry.route, 'index.html'), 'utf8'));
    for (const anchor of entry.anchors) {
      assert.ok(ids(document).includes(anchor), `${entry.route}#${anchor}: missing retirement anchor`);
      assert.ok(findAll(document, (node) => attribute(node, 'href') === archivedAnchor(entry, anchor)).length, `${anchor}: explicit archive destination missing`);
    }
  }
}
const current = receipt.mode === 'published' ? baseline : read(process.env.PULSE_CURRENT_BASELINE || 'tests/fixtures/beta10-release-baseline.json');
validateBaselineIdentity(receipt, current);
assert.equal(policy.comparisonCommit, current.sourceCommit);
for (const page of current.pages) {
  const document = documents.get(page.route); assert.ok(document, `${page.route}: missing selected page`);
  const historical = policy.entries.find((entry) => entry.source === page.source)?.anchors.filter((anchor) => !page.anchors.includes(anchor)) || [];
  const actualAnchors = findAll(content(document), node => attribute(node, 'id') !== undefined && attribute(node, 'data-pulse-presentation-id') === undefined).map(node => attribute(node, 'id')), expectedAnchors = [...page.anchors, ...historical];
  // References and example tabs can reorder sections without losing source IDs.
  if (page.source === 'docs/reference/environment.md' || page.source.startsWith('examples/')) { actualAnchors.sort(); expectedAnchors.sort(); }
  assert.deepEqual(actualAnchors, expectedAnchors, `${page.route}: selected-source and retirement parity`);
}
const currentSources = new Map(current.pages.map((page) => [page.source, page]));
for (const old of history.pages) {
  const missing = old.anchors.filter((anchor) => !currentSources.get(old.source)?.anchors.includes(anchor));
  if (missing.length) assert.deepEqual(policy.entries.find((entry) => entry.source === old.source)?.anchors, missing, `${old.route}: unmapped source retirement`);
}
assert.equal(receipt.pages.length, current.pages.length, 'Source eligibility differs from canonical baseline');
console.log(`Verified docs UX: ${receipt.pages.length} pages, ${publicPages.length} sidebar pages, ${sidebar.length} sections, ${catalog.versions.length} exact-version links and ${policy.entries.reduce((sum, entry) => sum + entry.anchors.length, 0)} explicit retired-anchor decisions.`);
