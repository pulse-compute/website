import assert from 'node:assert/strict';
import { selectDarkReportTheme } from './report-preview.mjs';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createBrowserContext } from './browser-context.mjs';
const landing = JSON.parse(readFileSync(new URL('../.pulse-content/landing.json', import.meta.url)));
const demos = JSON.parse(readFileSync(new URL('../src/data/demo-assets.json', import.meta.url)));
const report = demos.assets.find((asset) => asset.role === 'arc-report').path;
let browser;
async function session(options, policy) {
  const result = await createBrowserContext(options, policy); browser = result.browser; return result.context;
}
async function assertSelectedPanel(page, selected) {
  for (const id of ['report-stage', 'compare-stage']) {
    const panel = page.locator('#' + id), visible = id === selected;
    assert.equal(await panel.isVisible(), visible, `${id}: actual visibility`);
    const geometry = await panel.evaluate(node => ({ display: getComputedStyle(node).display, rects: node.getClientRects().length }));
    assert.equal(geometry.display === 'none', !visible, `${id}: computed display`);
    assert.equal(geometry.rects > 0, visible, `${id}: layout boxes`);
    assert.equal((await panel.boundingBox()) !== null, visible, `${id}: bounding box`);
  }
  for (const id of ['tab-report', 'tab-compare']) assert.ok(await page.locator('#' + id).isVisible());
}
async function assertChatAppCopy(page) {
  const copy = await page.locator('body').evaluate(body => {
    const clone = body.cloneNode(true);
    // Raw evidence/provenance and technical identifiers are intentionally
    // unchanged; inspect presentation text and accessibility labels separately.
    clone.querySelectorAll('script,style,pre,code').forEach(node => node.remove());
    return clone.textContent + [...body.querySelectorAll('[aria-label],[title],[alt]')]
      .flatMap(node => ['aria-label','title','alt'].map(name => node.getAttribute(name) || '')).join(' ');
  });
  assert.doesNotMatch(copy, /\bARC\b|nw\/arc/, 'Chat App presentation retains old app name');
}
async function assertTabsReachable(page) {
  for (const id of ['tab-report', 'tab-compare']) {
    assert.equal(await page.locator('#' + id).evaluate(node => {
      const r = node.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      return r.width > 0 && r.height > 0 && x >= 0 && x < innerWidth && y >= 0 && y < innerHeight
        && node.contains(document.elementFromPoint(x, y));
    }), true, `${id} must remain visible and unobstructed`);
  }
}
async function assertCodeContrast(page) {
  const colors = await page.locator('.editor code .line > span').evaluateAll(nodes =>
    [...new Set(nodes.filter(node => node.textContent.trim()).map(node => getComputedStyle(node).color))]);
  assert.ok(colors.length >= 5, `Syntax must render distinct token colors, got ${colors.join(', ')}`);
  assert.equal(await page.locator('.editor pre [style], .editor pre[style]').count(), 0, 'syntax must not depend on inline styles');
  const ratios = await page.locator('.editor pre').evaluate(pre => {
    const rgb = value => value.match(/[\d.]+/g).slice(0,3).map(Number);
    const luminance = values => values.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
      .reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0);
    let background = pre;
    while (getComputedStyle(background).backgroundColor === 'rgba(0, 0, 0, 0)') background = background.parentElement;
    const bg = luminance(rgb(getComputedStyle(background).backgroundColor));
    return [pre, ...pre.querySelectorAll('span')].filter(n => n.textContent.trim()).map(n => {
      const fg = luminance(rgb(getComputedStyle(n).color));
      return (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
    });
  });
  assert.ok(ratios.length > 5 && ratios.every(r => r >= 4.5), `Code contrast below 4.5: ${Math.min(...ratios)}`);
}
try {
  for (const width of [1440, 768, 390, 320]) {
    console.log(`Checking landing at ${width}px`);
    const ctx = await session({ viewport: { width, height: 1000 }, colorScheme: 'dark', reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(10_000);
    const errors = [], requests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => requests.push(new URL(request.url()).pathname));
    await page.goto('https://proof.invalid/');
    await page.getByRole('tab', { name: 'Report', exact: true }).waitFor();
    assert.doesNotMatch(await page.locator('body').innerText(), /\bARC\b/, 'homepage display copy');
    assert.match(await page.locator('#report-frame').getAttribute('title'), /Chat App/);
    if (width < 900) {
      const docs = page.locator('.mobile-docs'), github = page.locator('.nav-github');
      for (const link of [docs, github]) {
        assert.ok(await link.isVisible(), 'mobile header link visible');
        const box = await link.boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width, 'mobile link tap target fits');
        await link.focus(); assert.ok(await link.evaluate(node => document.activeElement === node), 'mobile link keyboard focus');
      }
      await docs.focus(); await page.keyboard.press('Tab');
      assert.ok(await github.evaluate(node => document.activeElement === node), 'Tab moves from mobile Docs to GitHub');
      assert.equal(await github.getAttribute('href'), 'https://github.com/pulse-compute/pulse');
      await docs.press('Enter'); assert.equal(new URL(page.url()).pathname, `/${landing.prefix}/getting-started/`);
      await page.goto('https://proof.invalid/');
      await page.locator('.mobile-docs').click(); assert.equal(new URL(page.url()).pathname, `/${landing.prefix}/getting-started/`);
      await page.goto('https://proof.invalid/');
    }
    assert.ok(!requests.includes(report), 'interactive report must not load on initial navigation');
    assert.equal(await page.locator('#report-frame').getAttribute('src'), null);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${width}: horizontal overflow`);
    assert.equal(await page.locator('.signal-runner').isVisible().catch(() => false), false, 'static hero rail');
    const compare = page.getByRole('tab', { name: /Compare/ });
    const reportTab = page.getByRole('tab', { name: 'Report', exact: true });
    await assertSelectedPanel(page, 'report-stage');
    await reportTab.focus(); await page.keyboard.press('ArrowRight');
    await assertSelectedPanel(page, 'compare-stage');
    assert.equal(await compare.getAttribute('aria-selected'), 'true');
    assert.ok(await compare.evaluate((node) => node === document.activeElement));
    assert.ok(await page.locator('#compare-stage').isVisible());
    assert.equal(await page.locator('.cmp-row').count(), 5, 'all changes retained');
    await page.locator('.removed-row summary').click();
    assert.ok(await page.locator('.removed-detail').isVisible());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${width}: compare overflow`);
    if (process.env.PULSE_SCREENSHOTS === '1') {
      await mkdir(new URL('../.pulse-site-preview/', import.meta.url), { recursive: true });
      await page.locator('h1').click();
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({ path: fileURLToPath(new URL(`../.pulse-site-preview/landing-compare-${width}.png`, import.meta.url)), fullPage: true });
    }
    await assertTabsReachable(page);
    for (let round = 0; round < 2; round++) {
      await reportTab.click(); await assertSelectedPanel(page, 'report-stage'); await assertTabsReachable(page);
      await compare.click(); await page.locator('.compare-smallprint').scrollIntoViewIfNeeded();
      await assertSelectedPanel(page, 'compare-stage');
      await assertTabsReachable(page);
    }
    await page.goto('https://proof.invalid/#compare-stage');
    await assertSelectedPanel(page, 'compare-stage');
    await assertTabsReachable(page);
    assert.equal(await compare.getAttribute('aria-selected'), 'true');
    await compare.focus(); await page.keyboard.press('Home');
    await assertSelectedPanel(page, 'report-stage');
    assert.equal(await reportTab.getAttribute('aria-selected'), 'true');
    await assertCodeContrast(page);
    assert.equal(await page.locator('.editor pre').textContent(), landing.example.code);
    await page.locator('#target-node').check();
    assert.ok(await page.locator('.node-profile').isVisible());
    assert.equal(await page.locator('.native-profile').isVisible(), false);
    await page.locator('#target-native').check();
    assert.ok(await page.locator('.native-profile').isVisible());
    if (landing.installCommand) {
      const copied = [];
      await page.exposeFunction('recordCopy', (value) => copied.push(value));
      await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (value) => window.recordCopy(value) } }));
      await page.locator('#copy-command').click();
      await page.waitForFunction(() => document.getElementById('copy-status').textContent === 'Install command copied.');
      assert.deepEqual(copied, [landing.installCommand]);
      await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } }));
      await page.locator('#copy-command').click();
      await page.waitForFunction(() => document.getElementById('copy-status').textContent.includes('Command selected'));
      assert.equal(await page.evaluate(() => getSelection().toString()), landing.installCommand);
    } else assert.equal(await page.locator('#install-command').count(), 0);
    await page.locator('#open-report').click();
    await page.locator('#report-frame').waitFor({ state: 'visible' });
    const iframe = page.frameLocator('#report-frame');
    await iframe.getByRole('heading', { name: /Route inventory/ }).waitFor();
    await iframe.locator('.route-table tbody tr').first().waitFor();
    assert.equal(await iframe.locator('h1').innerText(), 'Chat App');
    assert.doesNotMatch(await iframe.locator('body').innerText(), /\bARC\b/, 'iframe display copy');
    await assertChatAppCopy(iframe);

    assert.equal(requests.filter((url) => url === report).length, 1, 'report fetched only on first activation');
    assert.equal(await page.locator('#report-frame').getAttribute('sandbox'), 'allow-scripts allow-downloads');
    assert.ok(await page.locator('#close-report').evaluate((node) => node === document.activeElement));
    await page.keyboard.press('Shift+Tab');
    assert.ok(await page.evaluate(() => document.getElementById('report-modal').contains(document.activeElement)), 'modal focus must stay in dialog');
    if (width === 1440) {
      const downloadPromise = page.waitForEvent('download');
      await iframe.locator('#export-button').click();
      const download = await downloadPromise;
      assert.deepEqual(JSON.parse(readFileSync(await download.path(), 'utf8')),
        JSON.parse(await iframe.locator('#pulse-report-data').textContent()), 'Sandbox download preserves evidence');
    }
    await iframe.locator('#raw-button').click();
    await iframe.locator('#modal').waitFor({ state: 'visible' });
    await page.keyboard.press('Escape');
    await iframe.locator('#modal').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#report-modal').evaluate((node) => node.open), true, 'inner Escape should leave the outer viewer open');
    await iframe.getByRole('searchbox', { name: 'Search routes, handlers or bindings' }).focus();
    await page.keyboard.press('Escape');
    // dialog.close() clears open before its asynchronous close event restores
    // focus and scrolling. Wait for that observable cleanup, not just open.
    await page.waitForFunction(() => !document.getElementById('report-modal').open
      && !document.body.classList.contains('locked')
      && document.activeElement === document.getElementById('open-report'));
    assert.ok(await page.locator('#open-report').evaluate((node) => node === document.activeElement), 'restore launcher focus');
    assert.equal(await page.locator('body').evaluate((node) => node.classList.contains('locked')), false);
    const priorLoads = requests.filter((url) => url === report).length;
    assert.equal(await page.locator('#report-frame').getAttribute('src'), report);
    await page.locator('#open-report').click(); await page.locator('#close-report').click();
    assert.equal(requests.filter((url) => url === report).length, priorLoads, 'reopening retains the loaded fixture');
    if (process.env.PULSE_SCREENSHOTS === '1') {
      await page.locator('h1').click();
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({ path: fileURLToPath(new URL(`../.pulse-site-preview/landing-${width}.png`, import.meta.url)), fullPage: true });
    }
    const standalone = await ctx.newPage();
    standalone.on('pageerror', error => errors.push(error.message));
    const response = await standalone.goto('https://proof.invalid' + report);
    assert.equal(response.status(), 200); assert.match(response.headers()['content-type'], /text\/html/);
    await standalone.getByRole('heading', { name: /Route inventory/ }).waitFor();
    await standalone.locator('.route-table tbody tr').first().waitFor();
    assert.match(await standalone.title(), /Chat App/);
    // Reproduce a light OS plus persisted report preference, then exercise the
    // same explicit theme selection used by screenshot generation.
    await standalone.emulateMedia({ colorScheme: 'light' });
    if (await standalone.locator('html').getAttribute('data-theme') === 'dark') {
      await standalone.getByRole('button', { name: 'Switch to light theme', exact: true }).click();
    }
    await standalone.reload();
    assert.equal(await standalone.locator('html').getAttribute('data-theme'), 'light');
    await selectDarkReportTheme(standalone);
    assert.equal(await standalone.locator('html').getAttribute('data-theme'), 'dark');
    assert.doesNotMatch(await standalone.locator('body').innerText(), /\bARC\b/, 'standalone display copy');
    for (const view of ['resources', 'schemas', 'bindings', 'evidence', 'routes']) {
      await standalone.locator(`.nav-link[data-view="${view}"]:visible`).first().click();
      await assertChatAppCopy(standalone);
    }
    // The supplied viewer hides its design-details shortcut at narrow widths.
    if (await standalone.locator('#fixture-about').isVisible()) {
      await standalone.locator('#fixture-about').click(); await assertChatAppCopy(standalone);
      await standalone.locator('#modal-close').click();
    }
    assert.notEqual(await standalone.locator('body').evaluate(node => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)', 'standalone CSS applied');
    await standalone.getByRole('searchbox', { name: 'Search routes, handlers or bindings' }).fill('no-such-route');
    await standalone.waitForFunction(() => document.querySelectorAll('.route-table tbody tr').length === 0);
    const downloadPromise = standalone.waitForEvent('download');
    await standalone.locator('#export-button').click();
    const download = await downloadPromise;
    const exported = JSON.parse(readFileSync(await download.path(), 'utf8'));
    const capsule = await standalone.locator('#pulse-report-data').textContent();
    assert.deepEqual(exported, JSON.parse(capsule), 'Filtering must not change exported evidence');
    assert.deepEqual(ctx.cspViolations, [], 'CSP must permit standalone and sandboxed report assets');
    await standalone.close();
    const opened = ctx.waitForEvent('page');
    await page.getByRole('link', { name: 'Open standalone fixture' }).click();
    const linked = await opened; await linked.waitForLoadState();
    assert.equal(new URL(linked.url()).pathname, report);
    await linked.locator('.route-table tbody tr').first().waitFor(); await linked.close();
    await page.locator('#open-report').click();
    const fallbackOpened = ctx.waitForEvent('page');
    await page.locator('.modal-fallback').click();
    const fallback = await fallbackOpened; await fallback.waitForLoadState();
    assert.equal(new URL(fallback.url()).pathname, report);
    await fallback.locator('.route-table tbody tr').first().waitFor(); await fallback.close();
    await page.locator('#close-report').click();
    assert.deepEqual(errors, [], 'landing/fixture runtime errors');
    assert.deepEqual(ctx.cspViolations, [], 'CSP violations');
    await ctx.close(); await browser.close();
  }
  const noJs = await session({ javaScriptEnabled: false, viewport: { width: 390, height: 1000 }, reducedMotion: 'reduce' });
  const page = await noJs.newPage(); const requests = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await page.goto('https://proof.invalid/');
  assert.ok(await page.locator('.mobile-docs').isVisible());
  assert.ok(await page.locator('.nav-github').isVisible());
  await assertSelectedPanel(page, 'report-stage');
  for (const id of ['development', 'get-started']) assert.ok(await page.locator('#' + id).isVisible(), `${id}: no-JS reading`);
  await page.locator('#tab-compare').click();
  await assertSelectedPanel(page, 'compare-stage');
  assert.equal(new URL(page.url()).hash, '#compare-stage');
  await assertTabsReachable(page);
  await assertCodeContrast(page);
  await page.locator('#tab-report').click(); await assertSelectedPanel(page, 'report-stage'); await assertTabsReachable(page);
  await page.locator('#tab-compare').click(); await assertSelectedPanel(page, 'compare-stage'); await assertTabsReachable(page);
  await page.locator('.removed-row summary').click(); assert.ok(await page.locator('.removed-detail').isVisible());
  await page.locator('#target-node').check(); assert.ok(await page.locator('.node-profile').isVisible());
  assert.equal(await page.locator('#copy-command').isVisible().catch(() => false), false);
  assert.equal(await page.locator('#open-report').isVisible(), false);
  assert.ok(!requests.includes(report), 'no-JS page must not load interactive report');
  assert.ok(await page.getByRole('link', { name: 'Open standalone fixture' }).isVisible());
  await page.locator('#quickstart-link').click(); assert.equal(new URL(page.url()).pathname, `/${landing.prefix}/getting-started/`);
  await noJs.close(); await browser.close();
  // Exercise the fallback with scripts and style attributes blocked by a response
  // policy. This is a regression probe, not a claim about the active CDN policy.
  for (const width of [1440, 768, 390, 320]) {
    const ctx = await session({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' }, {
      contentSecurityPolicy: "default-src 'self'; img-src 'self' data:; script-src 'none'; style-src 'self'; style-src-attr 'none'",
    });
    const page = await ctx.newPage();
    await page.goto('https://proof.invalid/');
    await assertSelectedPanel(page, 'report-stage'); await assertCodeContrast(page);
    assert.ok(await page.locator('link[rel=stylesheet]').evaluateAll(links => links.length > 0 && links.every(link => link.sheet)), 'external stylesheets loaded');
    for (let round = 0; round < 2; round++) {
      await page.locator('#tab-compare').click(); await assertSelectedPanel(page, 'compare-stage'); await assertTabsReachable(page);
      await page.locator('#tab-report').click(); await assertSelectedPanel(page, 'report-stage'); await assertTabsReachable(page);
    }
    await page.goto('https://proof.invalid/#compare-stage'); await assertSelectedPanel(page, 'compare-stage');
    await page.locator('.removed-row summary').click(); assert.ok(await page.locator('.removed-detail').isVisible());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${width}: strict CSP overflow`);
    await ctx.close(); await browser.close();
  }
  console.log(`Landing checks passed: ${landing.mode}, four widths, lazy report, tabs, profiles, copy/fallback, modal focus/Escape/restore and no-JS reading.`);
} finally { await browser?.close(); }
