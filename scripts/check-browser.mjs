import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const output = fileURLToPath(new URL('../dist/', import.meta.url));
const screenshots = fileURLToPath(new URL('../.pulse-site-preview/', import.meta.url));
const imported = JSON.parse(readFileSync(new URL('../.pulse-content/import-manifest.json', import.meta.url), 'utf8'));
const prefix = `/${imported.prefix}/`;
const routes = ['/', prefix + '', prefix + 'getting-started/', prefix + 'reference/cli/', prefix + 'api/', prefix + 'examples/01-hello-json/', '/proof/markdown/'];
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.svg': 'image/svg+xml' };
const launchOptions = {
  executablePath: process.env.PULSE_BROWSER_EXECUTABLE || undefined,
  args: process.env.PULSE_BROWSER_SINGLE_PROCESS === '1' ? ['--single-process', '--no-zygote'] : [],
};
let browser;
async function context(options) {
  browser = await chromium.launch(launchOptions);
  const context = await browser.newContext(options);
  // Serve only the built artifact through Playwright; no server, remote assets,
  // Pulse checkout, account/session, or production network access is required.
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://proof.invalid') return route.abort();
    const file = resolve(output, '.' + url.pathname, url.pathname.endsWith('/') ? 'index.html' : '');
    if (!file.startsWith(output)) return route.abort();
    try { await route.fulfill({ body: await readFile(file), contentType: mime[extname(file)] || 'application/octet-stream' }); }
    catch { await route.fulfill({ status: 404, body: await readFile(resolve(output, '404.html')), contentType: 'text/html' }); }
  });
  return context;
}
try {
  for (const width of [1440, 768, 390, 320]) {
    const ctx = await context({ viewport: { width, height: 1000 }, colorScheme: 'dark', reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    for (const route of routes) {
      const response = await page.goto('https://proof.invalid' + route);
      assert.equal(response.status(), 200, `${width}px ${route}: response`);
      await page.locator('h1').waitFor({ state: 'visible' });
      assert.equal(await page.locator('h1').count(), 1, `${route}: one page title`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      assert.equal(overflow, false, `${width}px ${route}: horizontal overflow`);
    }
    await page.goto('https://proof.invalid' + prefix + 'alpha-scope/?mode=read#preview-scope');
    await page.waitForURL('**/preview-scope/?mode=read#preview-scope');
    assert.equal(new URL(page.url()).search, '?mode=read');
    assert.equal(new URL(page.url()).hash, '#preview-scope');
    await page.goto('https://proof.invalid/');
    await page.keyboard.press('Tab');
    assert.equal(await page.locator(':focus').innerText(), 'Skip to content', 'keyboard skip link');
    await page.keyboard.press('Enter');
    await page.locator('.hero-actions .secondary').click();
    assert.equal(new URL(page.url()).pathname, prefix + 'getting-started/', 'hero documentation CTA');
    if (width <= 768) {
      const menu = page.getByRole('button', { name: 'Menu', exact: true });
      await menu.focus();
      await page.keyboard.press('Enter');
      const sidebar = page.locator('#starlight__sidebar');
      assert.equal(await sidebar.evaluate((node) => node.matches(':popover-open')), true, 'mobile menu opens by keyboard');
      await page.keyboard.press('Escape');
      assert.equal(await sidebar.evaluate((node) => node.matches(':popover-open')), false, 'mobile menu closes with Escape');
      await menu.focus();
      await page.keyboard.press('Enter');
      await sidebar.getByRole('link', { name: 'API', exact: true }).click();
      assert.equal(new URL(page.url()).pathname, prefix + 'api/', 'mobile docs navigation');
    }
    if (process.env.PULSE_SCREENSHOTS === '1') {
      await mkdir(screenshots, { recursive: true });
      for (const [label, route] of [['hero', '/'], ['docs', prefix + 'getting-started/']]) {
        await page.goto('https://proof.invalid' + route);
        await page.screenshot({ path: resolve(screenshots, `${label}-${width}.png`), fullPage: true });
      }
    }
    assert.deepEqual(errors, [], `${width}px: browser errors`);
    await ctx.close();
    await browser.close();
  }
  const noJs = await context({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const page = await noJs.newPage();
  for (const route of routes) {
    await page.goto('https://proof.invalid' + route);
    assert.ok(await page.locator('h1').isVisible(), `${route}: no-JS title`);
    const region = page.locator(route === '/' ? '.hero-deck' : '.sl-markdown-content');
    assert.ok((await region.innerText()).length > 50, `${route}: no-JS reading`);
  }
  await page.goto('https://proof.invalid' + prefix);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.locator('#starlight__sidebar').getByRole('link', { name: 'API', exact: true }).click();
  assert.equal(new URL(page.url()).pathname, prefix + 'api/', 'no-JS mobile navigation');
  // The proof emits no published exact-version tree and must not redirect one.
  await page.goto('https://proof.invalid' + prefix + 'alpha-scope/?mode=read#current-beta-scope');
  assert.equal(await page.locator('#destination').getAttribute('href'), prefix + 'preview-scope/', 'no-JS alias fallback');
  await page.locator('#destination').click();
  assert.equal(new URL(page.url()).pathname, prefix + 'preview-scope/');
  const missing = await page.goto('https://proof.invalid/v1.0.0-beta.7/api/');
  assert.equal(missing.status(), 404);
  assert.equal(new URL(page.url()).pathname, '/v1.0.0-beta.7/api/');
  await noJs.close();
  console.log(`Browser proof passed: Chromium ${browser.version()}, 7 routes at 1440/768/390/320px, keyboard/mobile navigation, query/fragment-preserving aliases and no-JS reading/fallback.`);
} finally { await browser?.close(); }
