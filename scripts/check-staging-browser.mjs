import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { validateConfig } from './delivery.mjs';
const config = validateConfig(JSON.parse(readFileSync('staging.json')));
if (config.environment !== 'website-staging' || !config.stagingEnabled || config.origin.endsWith('.invalid')) throw new Error('Reviewed staging origin required');
const browser = await chromium.launch();
const checks = [];
try {
  for (const width of [1440, 390, 320]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
    const errors = [], violations = [];
    await context.addInitScript(() => { window.policyViolations = []; document.addEventListener('securitypolicyviolation', (event) => window.policyViolations.push(event.violatedDirective)); });
    const page = await context.newPage(); page.on('pageerror', (error) => errors.push(error.message));
    const response = await page.goto(config.origin + '/');
    assert.equal(response.status(), 200); assert.ok(response.headers()['x-served-by']);
    await page.getByRole('tab', { name: 'Report', exact: true }).waitFor();
    await page.locator('#open-report').click();
    await page.frameLocator('#report-frame').getByRole('heading', { name: /Route inventory/ }).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    for (const frame of page.frames()) violations.push(...await frame.evaluate(() => window.policyViolations || []));
    await page.goto(config.origin + '/latest/getting-started/?mode=read#build');
    const versions = page.locator('.pulse-versions summary'); await versions.focus(); await page.keyboard.press('Enter');
    assert.equal(await page.locator('.pulse-versions').getAttribute('open'), ''); await versions.click();
    if (width < 800) await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.locator('starlight-theme-select select:visible').first().selectOption('light');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    if (width < 800) await page.keyboard.press('Escape');
    await page.reload();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    await page.keyboard.press('Control+k');
    const input = page.locator('site-search dialog .pagefind-ui__search-input'); await input.waitFor(); await input.fill('corpus probe');
    await page.locator('.pagefind-ui__result-link[href*="examples/12-pulse-context-mcp/"]').first().waitFor(); await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    violations.push(...await page.evaluate(() => window.policyViolations));
    assert.deepEqual(errors, []); assert.deepEqual(violations, []);
    checks.push({ width, landing: true, report: true, search: true, theme: true, keyboard: true, csp: true }); await context.close();
  }
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
  const page = await context.newPage(); await page.goto(config.origin + '/latest/reference/cli/');
  assert.ok((await page.locator('.sl-markdown-content').innerText()).length > 500); await page.locator('.pulse-versions summary').click();
  assert.ok(await page.getByRole('navigation', { name: 'Documentation versions', exact: true }).isVisible()); await context.close();
  writeFileSync('.pulse-site-preview/staging-browser.json', JSON.stringify({ schemaVersion: 'pulse.website-staging-browser.v1', origin: config.origin, checks, noJavaScript: true }, null, 2) + '\n');
} finally { await browser.close(); }
