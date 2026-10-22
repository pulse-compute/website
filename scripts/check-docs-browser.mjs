import { checkDesktopToc } from './check-desktop-toc-browser.mjs';
import { checkReferenceBrowser } from './check-reference-browser.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createBrowserContext } from './browser-context.mjs';
import { policy, validatePreviewRetirementPolicy } from './retired-anchors.mjs';
const root = new URL('../', import.meta.url);
const receipt = JSON.parse(readFileSync(new URL('.pulse-content/import-manifest.json', root)));
const catalog = JSON.parse(readFileSync(new URL('src/data/version-links.json', root)));
validatePreviewRetirementPolicy(receipt);
const exact = process.env.PULSE_EXACT_SNAPSHOT === '1';
const prefix = `/${exact ? receipt.tag : receipt.prefix}/`;
let browser;
const session = async (options) => { const result = await createBrowserContext(options); browser = result.browser; return result.context; };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
const checkGuides = async (page) => {
  await page.goto(`https://proof.invalid${prefix}guides/deploying-fastly/`);
  const group = page.locator('#starlight__sidebar details').filter({ has: page.locator('summary', { hasText: /^Guides$/ }) });
  assert.deepEqual(await group.locator('a').evaluateAll(links => links.map(a => a.getAttribute('href'))),
    ['routing', 'json-schemas', 'fetching-and-composition', 'project-lifecycle', 'events', 'migrating-from-express', 'deploying-node', 'deploying-fastly', 'troubleshooting'].map(route => `${prefix}guides/${route}/`));
  const related = page.getByRole('navigation', { name: 'Fastly guides', exact: true });
  assert.deepEqual(await related.locator('a').evaluateAll(links => links.map(a => a.getAttribute('href'))),
    [`${prefix}guides/fastly-capabilities/`, `${prefix}guides/grip/`]);
  await related.getByRole('link', { name: 'GRIP and Fanout', exact: true }).click();
  assert.equal(new URL(page.url()).pathname, prefix + 'guides/grip/');
  for (const route of ['grip', 'fastly-capabilities', 'compatibility-imports']) {
    const response = await page.goto(`https://proof.invalid${prefix}guides/${route}/`);
    assert.equal(response.status(), 200);
    assert.ok((await page.locator('.sl-markdown-content').innerText()).length > 200);
    assert.equal(await page.locator(`#starlight__sidebar a[href="${prefix}guides/${route}/"]`).count(), 0);
    assert.equal(await overflow(page), false);
  }
};
const checkPackageIndex = async (page) => {
  await page.goto(`https://proof.invalid${prefix}packages/`);
  const tables = page.locator('table.pulse-package-index');
  if (await tables.count()) {
    assert.equal(await tables.count(), 3);
    assert.equal(await tables.evaluateAll(nodes => nodes.every(node => node.scrollWidth <= node.clientWidth + 1)), true, 'package chooser must fit without clipping');
    const summary = page.locator('.sl-markdown-content summary');
    await summary.focus(); await page.keyboard.press('Enter');
    assert.equal(await summary.evaluate(node => node.parentElement.open), true);
    assert.ok((await page.locator('.sl-markdown-content details').innerText()).includes('@pulse-compute/pulse'));
  }
};
try {
  await checkDesktopToc(prefix);
  await checkReferenceBrowser(prefix);
  // Direct routes remain readable, including without JavaScript.
  for (const javaScriptEnabled of [true, false]) {
    const context = await session({ viewport: { width: 390, height: 1000 }, javaScriptEnabled });
    const page = await context.newPage();
    for (const [route, title] of [['preview-scope/', 'Beta scope'], ['architecture/vision/', 'Pulse Vision'], ['architecture/current-contracts/', 'Current architecture contracts']]) {
      await page.goto(`https://proof.invalid${prefix}${route}`);
      assert.equal(await page.locator('h1').innerText(), title);
      assert.ok((await page.locator('.sl-markdown-content').innerText()).length > 200);
      assert.equal(await page.locator(`#starlight__sidebar a[href="${prefix}${route}"]`).count(), 0);
    }
    await checkGuides(page);
    await checkPackageIndex(page);
    await page.goto(`https://proof.invalid${prefix}getting-started/`);
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    const groups = page.locator('#starlight__sidebar details');
    assert.deepEqual(await groups.locator('summary').allTextContents().then(labels => labels.map(s => s.trim())),
      ['Start', 'Guides', 'Examples', 'Reference', 'Packages', 'Concepts', 'Authors and contributors']);
    assert.deepEqual(await groups.evaluateAll(nodes => nodes.map(n => n.open)), [true, false, false, false, false, false, false]);
    const examples = groups.filter({ has: page.locator('summary', { hasText: /^Examples$/ }) });
    await examples.locator('summary').focus(); await page.keyboard.press('Enter');
    assert.equal(await examples.getAttribute('open'), '');
    await examples.getByRole('link', { name: 'Hello JSON', exact: true }).click();
    assert.equal(new URL(page.url()).pathname, prefix + 'examples/01-hello-json/');
    await browser.close();
  }
  for (const width of [1440, 768, 390, 320]) {
    const context = await session({ viewport: { width, height: 1000 }, colorScheme: 'dark', reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors = []; page.on('pageerror', (error) => errors.push(error.message));
    await checkGuides(page);
    await checkPackageIndex(page);
    await page.goto(`https://proof.invalid${prefix}getting-started/?mode=read#build`);
    assert.equal(await overflow(page), false, `${width}px docs overflow`);
    for (const route of ['preview-scope/', 'architecture/vision/']) {
      assert.equal(await page.locator(`#starlight__sidebar a[href="${prefix}${route}"]`).count(), 0, 'omitted menu entry');
    }
    // Native disclosure is available on every viewport, independent of the mobile menu.
    const versions = page.locator('.pulse-versions summary');
    await versions.focus(); await page.keyboard.press('Enter');
    assert.equal(await page.locator('.pulse-versions').getAttribute('open'), '', 'version disclosure opens by keyboard');
    await page.keyboard.press('Tab');
    assert.equal(await page.locator(':focus').evaluate((node) => node.closest('nav')?.getAttribute('aria-label')), 'Documentation versions');
    assert.equal(await overflow(page), false, 'version menu overflow');
    const links = await page.getByRole('navigation', { name: 'Documentation versions', exact: true }).locator('a').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    for (const entry of catalog.versions) assert.ok(links.includes(`${catalog.origin}/${entry.segment}/`));
    if (receipt.mode === 'published') assert.ok(links.includes(`${catalog.origin}/v${receipt.releaseVersion}/getting-started/?mode=read#build`), 'exact page keeps query/fragment');
    else assert.equal(await page.locator('[data-exact-page]').count(), 0, 'preview cannot claim same released page');
    await versions.click();
    // Full mobile sidebar retains native keyboard/no-JS behavior.
    if (width < 800) {
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      await page.locator('#starlight__sidebar').getByText('Packages', { exact: true }).click();
      await page.locator('#starlight__sidebar').getByRole('link', { name: 'Package overview', exact: true }).click();
      assert.equal(new URL(page.url()).pathname, prefix + 'packages/');
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
    }
    const theme = page.locator('starlight-theme-select select:visible').first();
    await theme.selectOption('light');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    await page.reload();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light', 'theme persists');
    if (width < 800) await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.locator('starlight-theme-select select:visible').first().selectOption('dark');
    if (width < 800) await page.keyboard.press('Escape');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    await page.keyboard.press('Control+k');
    const searchDialog = page.locator('site-search dialog');
    assert.equal(await searchDialog.getAttribute('open'), '');
    const input = searchDialog.locator('.pagefind-ui__search-input');
    await input.waitFor({ state: 'visible' }); await input.fill('Pulse context MCP server');
    const results = searchDialog.locator('.pagefind-ui__result-link');
    await searchDialog.locator('.pagefind-ui__result-link[href*="examples/12-pulse-context-mcp/"]').first().waitFor({ state: 'visible' });
    const resultLinks = await results.evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    assert.ok(resultLinks.some((link) => link.includes('examples/12-pulse-context-mcp/')));
    assert.ok(resultLinks.every((link) => link.startsWith(prefix) && !link.includes('/maintainers/')));
    assert.equal(await overflow(page), false, `${width}px search overflow`);
    await page.keyboard.press('Escape');
    assert.equal(await searchDialog.getAttribute('open'), null);
    const searchButton = page.locator('button[data-open-modal]');
    await searchButton.focus(); await page.keyboard.press('Enter');
    assert.equal(await input.evaluate((node) => document.activeElement === node), true, 'keyboard search enters the input');
    await page.keyboard.press('Escape');
    assert.equal(await searchButton.evaluate((node) => document.activeElement === node), true, 'search close restores launcher focus');
    // Enumerate actual Pagefind output, not just the importer's visibility flags.
    if (width === 1440) {
      const indexed = await page.evaluate(async (searchPath) => {
        const pagefind = await import(searchPath);
        const all = await pagefind.search(null);
        return Promise.all(all.results.map(async (result) => (await result.data()).url));
      }, exact ? `${prefix}pagefind/pagefind.js` : '/pagefind/pagefind.js');
      assert.deepEqual(indexed.sort(), receipt.pages.filter((page) => !page.hiddenInSearch).map((page) => prefix + page.route).sort(), 'actual search corpus must exactly equal visible selected-source pages');
    }
    if (process.env.PULSE_SCREENSHOTS === '1') {
      await page.goto(`https://proof.invalid${prefix}getting-started/`);
      const directory = fileURLToPath(new URL('.pulse-site-preview/', root)); await mkdir(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/docs-web04-${width}.png`, fullPage: true });
    }
    assert.deepEqual(errors, [], 'browser errors');
    assert.deepEqual(context.cspViolations, [], 'CSP violations, including Pagefind Wasm search');
    await context.close(); await browser.close();
  }
  const noJs = await session({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false, colorScheme: 'light' });
  const page = await noJs.newPage();
  await page.goto(`https://proof.invalid${prefix}reference/cli/`);
  assert.ok((await page.locator('.sl-markdown-content').innerText()).length > 500);
  assert.ok(await page.locator('.pulse-nojs').isVisible());
  await page.locator('.pulse-versions summary').click();
  assert.ok(await page.getByRole('navigation', { name: 'Documentation versions', exact: true }).isVisible());
  assert.equal(await overflow(page), false);
  await page.locator('.pulse-versions summary').click();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.locator('#starlight__sidebar').getByText('Guides', { exact: true }).click();
  await page.locator('#starlight__sidebar').getByRole('link', { name: 'Project lifecycle', exact: true }).click();
  assert.equal(new URL(page.url()).pathname, prefix + 'guides/project-lifecycle/');
  if (receipt.commit === policy.comparisonCommit) {
    for (const entry of policy.entries) {
      const response = await page.goto(`https://proof.invalid${prefix}${entry.route}`);
      assert.equal(response.status(), 200);
      for (const anchor of entry.anchors) {
        await page.goto(`https://proof.invalid${prefix}${entry.route}#${anchor}`);
        assert.equal(new URL(page.url()).hash, `#${anchor}`);
        const target = page.locator(`[id="${anchor}"]`);
        assert.equal(await target.count(), 1);
        assert.ok(await target.locator('a').getAttribute('href') === `${catalog.origin}/${policy.archiveSegment}/${entry.route}#${anchor}`);
      }
    }
  }
  for (const version of ['v1.0.0-beta.5', 'v9.9.9', 'v1.0.0-beta.7']) {
    const response = await page.goto(`https://proof.invalid/${version}/reference/cli/?x=1#commands`);
    assert.equal(response.status(), 404); assert.equal(new URL(page.url()).pathname, `/${version}/reference/cli/`);
  }
  await noJs.close();
  console.log(`Docs browser checks passed: Chromium ${browser.version()}, ${receipt.mode}, 4 widths, full Pagefind corpus, keyboard search/versions, persisted themes, mobile/no-JS navigation and historical/not-found behavior.`);
} finally { await browser?.close(); }
