import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createBrowserContext } from './browser-context.mjs';
const landing = JSON.parse(readFileSync(new URL('../.pulse-content/landing.json', import.meta.url)));
const demos = JSON.parse(readFileSync(new URL('../src/data/demo-assets.json', import.meta.url)));
const report = demos.assets.find((asset) => asset.role === 'arc-report').path;
let browser;
async function session(options) {
  const result = await createBrowserContext(options); browser = result.browser; return result.context;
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
    assert.ok(!requests.includes(report), 'interactive report must not load on initial navigation');
    assert.equal(await page.locator('#report-frame').getAttribute('src'), null);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${width}: horizontal overflow`);
    assert.equal(await page.locator('.signal-runner').isVisible().catch(() => false), false, 'static hero rail');
    const compare = page.getByRole('tab', { name: /Compare/ });
    const reportTab = page.getByRole('tab', { name: 'Report', exact: true });
    await reportTab.focus(); await page.keyboard.press('ArrowRight');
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
    await compare.focus(); await page.keyboard.press('Home');
    assert.equal(await reportTab.getAttribute('aria-selected'), 'true');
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
    assert.equal(requests.filter((url) => url === report).length, 1, 'report fetched only on first activation');
    assert.equal(await page.locator('#report-frame').getAttribute('sandbox'), 'allow-scripts allow-downloads');
    assert.ok(await page.locator('#close-report').evaluate((node) => node === document.activeElement));
    await page.keyboard.press('Shift+Tab');
    assert.ok(await page.evaluate(() => document.getElementById('report-modal').contains(document.activeElement)), 'modal focus must stay in dialog');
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
    assert.deepEqual(errors, [], 'landing/fixture runtime errors');
    await ctx.close(); await browser.close();
  }
  const noJs = await session({ javaScriptEnabled: false, viewport: { width: 390, height: 1000 }, reducedMotion: 'reduce' });
  const page = await noJs.newPage(); const requests = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await page.goto('https://proof.invalid/');
  for (const id of ['report-stage', 'compare-stage', 'development', 'get-started']) assert.ok(await page.locator('#' + id).isVisible(), `${id}: no-JS reading`);
  await page.locator('#tab-compare').click();
  assert.equal(new URL(page.url()).hash, '#compare-stage');
  await page.locator('.removed-row summary').click(); assert.ok(await page.locator('.removed-detail').isVisible());
  await page.locator('#target-node').check(); assert.ok(await page.locator('.node-profile').isVisible());
  assert.equal(await page.locator('#copy-command').isVisible().catch(() => false), false);
  assert.equal(await page.locator('#open-report').isVisible(), false);
  assert.ok(!requests.includes(report), 'no-JS page must not load interactive report');
  assert.ok(await page.getByRole('link', { name: 'Open standalone fixture' }).isVisible());
  await page.locator('#quickstart-link').click(); assert.equal(new URL(page.url()).pathname, `/${landing.prefix}/getting-started/`);
  await noJs.close();
  console.log(`Landing checks passed: ${landing.mode}, four widths, lazy report, tabs, profiles, copy/fallback, modal focus/Escape/restore and no-JS reading.`);
} finally { await browser?.close(); }
