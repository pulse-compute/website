import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { docsNavigation, isSidebarPage, relatedGuides } from '../scripts/docs-navigation.mjs';
import { validateVersionLinks } from '../scripts/version-links.mjs';
import { retiredSections, validatePreviewRetirementPolicy } from '../scripts/retired-anchors.mjs';
const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url)));
const catalog = read('../src/data/version-links.json'), lock = read('../source-lock.json');
test('navigation classifies every public page once, adapts to prefix, and rejects unowned sources', () => {
  const pages = ['docs/README.md', 'docs/packages/README.md', 'docs/architecture/overview.md', 'docs/contributing/README.md', 'API.md', 'examples/test/README.md', 'docs/guides/routing.md', 'docs/maintainers/testing.md'].map((source, i) => ({ source, route: `page-${i}/`, title: source, hiddenInNavigation: source.includes('maintainers/') }));
  for (const prefix of ['latest', 'preview']) {
    const sidebar = docsNavigation({ pages, prefix });
    assert.equal(sidebar.length, 7);
    const links = sidebar.flatMap((section) => section.items.map((item) => item.link));
    assert.deepEqual(links.sort(), pages.filter((p) => !p.hiddenInNavigation).map((p) => `/${prefix}/${p.route}`).sort());
  }
  assert.throws(() => docsNavigation({ pages: [...pages, { source: 'docs/unclassified.md' }], prefix: 'latest' }), /Unclassified/);
});
test('version links bind current catalog to lock and reject ambiguous or unsafe destinations', () => {
  assert.equal(validateVersionLinks(catalog, lock), catalog);
  for (const mutate of [
    (c) => { c.origin = 'https://other.invalid'; },
    (c) => { c.latest = '1.0.0-beta.8'; },
    (c) => { c.source.commit = 'a'.repeat(40); },
    (c) => { c.versions.push(c.versions[0]); },
    (c) => { c.versions[1].status = 'current'; },
    (c) => { c.versions[1].segment = '../latest'; },
  ]) { const copy = structuredClone(catalog); mutate(copy); assert.throws(() => validateVersionLinks(copy, lock)); }
  assert.ok(!catalog.versions.some((entry) => entry.version === '1.0.0-beta.5'), 'unpublished docs exception stays absent');
  const source = { ...catalog.source, latest: catalog.latest, versions: catalog.versions };
  assert.equal(validateVersionLinks(catalog, lock, source), catalog);
  assert.throws(() => validateVersionLinks(catalog, lock, { ...source, versions: source.versions.slice(0, 2) }), /immutable published catalog/);
});
test('retired sections are explicit archive lookups and do not replace retained source anchors', () => {
  assert.equal(retiredSections('docs/contributing/README.md', new Set(['contributing-documentation'])), '');
  const html = retiredSections('docs/contributing/README.md', new Set());
  assert.ok(html.includes('id="contributing-documentation"'));
  assert.ok(html.includes('https://pulsecompute.io/v1.0.0-beta.7/contributing/#contributing-documentation'));
  assert.ok(html.includes('data-pagefind-ignore'));
  assert.equal(retiredSections('docs/getting-started.md', new Set()), '');
});

test('released-source retirement decisions account for every missing historical anchor without replacing current IDs', () => {
  const old = read('fixtures/beta7-anchors.json'), current = read('fixtures/beta10-release-baseline.json'), policy = read('../src/data/retired-anchors.json');
  assert.equal(policy.publishedCommit, old.sourceCommit); assert.equal(policy.comparisonCommit, current.sourceCommit);
  const missing = old.pages.flatMap((page) => {
    const selected = current.pages.find((p) => p.source === page.source);
    const anchors = page.anchors.filter((anchor) => !selected?.anchors.includes(anchor));
    return anchors.length ? [{ source: page.source, route: page.route, anchors, kind: selected ? 'section-retired' : 'page-retired' }] : [];
  });
  assert.deepEqual(policy.entries.map(({source,route,anchors,kind}) => ({source,route,anchors,kind})), missing);
  assert.equal(missing.reduce((sum, entry) => sum + entry.anchors.length, 0), 49);
  assert.ok(catalog.versions.some((entry) => entry.version === '1.0.0-beta.8' && entry.status === 'archived'));
  assert.ok(catalog.versions.some((entry) => entry.version === '1.0.0-beta.7' && entry.status === 'archived'));
});

test('beta.10 preview accounts for every historical retirement without advancing the published policy', () => {
  const old = read('fixtures/beta7-anchors.json');
  const current = read('fixtures/beta10-preview-cbfb9a8-baseline.json');
  const policy = read('fixtures/beta10-preview-cbfb9a8-retired-anchors.json');
  const published = read('../src/data/retired-anchors.json');
  const receipt = { mode: 'unreleased-preview', commit: current.sourceCommit };
  validatePreviewRetirementPolicy(receipt, policy, 'explicit-preview.json');
  const missing = old.pages.flatMap(page => {
    const selected = current.pages.find(p => p.source === page.source);
    const anchors = page.anchors.filter(anchor => !selected?.anchors.includes(anchor));
    return anchors.length ? [{ source: page.source, route: page.route, anchors, kind: selected ? 'section-retired' : 'page-retired' }] : [];
  }).sort((a,b) => a.source.localeCompare(b.source, 'en'));
  assert.deepEqual(policy.entries.map(({source,route,anchors,kind}) => ({source,route,anchors,kind})), missing);
  assert.equal(missing.reduce((sum, entry) => sum + entry.anchors.length, 0), 49);
  assert.equal(published.comparisonCommit, lock.commit);
  assert.throws(() => validatePreviewRetirementPolicy({ ...receipt, mode: 'published' }, policy, 'override'), /preview-only/);
  assert.throws(() => validatePreviewRetirementPolicy({ ...receipt, commit: 'a'.repeat(40) }, policy, 'override'), /source mismatch/);
  for (const field of ['publishedCommit', 'archiveSegment']) {
    assert.throws(() => validatePreviewRetirementPolicy(receipt, { ...policy, [field]: 'wrong' }, 'override'), /mismatch/);
  }
});

test('Beta scope and Pulse Vision are menu omissions, not source or route exclusions', () => {
  const pages = [
    { source:'docs/preview-scope.md', route:'preview-scope/', title:'Beta scope', hiddenInNavigation:false, hiddenInSearch:false },
    { source:'docs/architecture/vision.md', route:'architecture/vision/', title:'Pulse Vision', hiddenInNavigation:false, hiddenInSearch:false },
    { source:'docs/getting-started.md', route:'getting-started/', title:'Get started', hiddenInNavigation:false },
  ];
  const before = structuredClone(pages);
  for (const prefix of ['latest','preview']) {
    const sidebar = docsNavigation({ pages, prefix });
    assert.deepEqual(sidebar.flatMap(s=>s.items.map(i=>i.link)), [`/${prefix}/getting-started/`]);
    assert.deepEqual(pages,before);
    assert.equal(isSidebarPage(pages[0]),false); assert.equal(isSidebarPage(pages[1]),false);
  }
});

test('approved menu order, labels and collapse defaults hold for published and preview prefixes', async () => {
  const { assertMenuContract } = await import('./menu-contract.mjs');
  const baseline = read('fixtures/beta9-baseline.json');
  for (const prefix of ['latest', 'preview']) assertMenuContract({ ...baseline, prefix });
});


test('specialist guides retain source/search identity and contextual links for either source prefix', () => {
  const baseline = read('fixtures/beta9-baseline.json');
  const before = structuredClone(baseline);
  for (const prefix of ['latest', 'preview']) {
    const receipt = { ...baseline, prefix };
    assert.deepEqual(relatedGuides(receipt, 'docs/guides/deploying-fastly.md').map(link => link.link),
      [`/${prefix}/guides/fastly-capabilities/`, `/${prefix}/guides/grip/`]);
    assert.deepEqual(relatedGuides(receipt, 'docs/guides/routing.md'), []);
    for (const name of ['grip', 'fastly-capabilities', 'compatibility-imports']) {
      const page = receipt.pages.find(page => page.source === `docs/guides/${name}.md`);
      assert(page); assert.equal(page.hiddenInSearch, false); assert.equal(isSidebarPage(page), false);
    }
  }
  assert.deepEqual(baseline, before);
  assert.deepEqual(relatedGuides({ pages: [], prefix: 'preview' }, 'docs/guides/deploying-fastly.md'), []);
});


test('Native optimization is discoverable beside CLI without changing older source inventories', () => {
  const baseline = read('fixtures/beta9-baseline.json');
  const reference = { source: 'docs/reference/native-build-optimization.md',
    route: 'reference/native-build-optimization/', title: 'Native build optimization',
    hiddenInNavigation: false, hiddenInSearch: false };
  for (const prefix of ['latest', 'preview']) {
    const older = docsNavigation({ ...baseline, prefix });
    assert.ok(!older.flatMap(section => section.items).some(item => item.link.includes(reference.route)));
    const receipt = { ...baseline, prefix, pages: [...baseline.pages, reference] };
    const menu = docsNavigation(receipt).find(section => section.label === 'Reference').items;
    const cli = menu.findIndex(item => item.link === `/${prefix}/reference/cli/`);
    assert.deepEqual(menu[cli + 1], { label: reference.title, link: `/${prefix}/${reference.route}` });
    assert.equal(receipt.pages.at(-1).hiddenInSearch, false);
  }
});
