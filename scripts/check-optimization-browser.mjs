import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { verifyOptimization } from './verify-optimization.mjs';
import { createBrowserContext } from './browser-context.mjs';
import { responsePolicy } from './response-policy.mjs';
const { receipt, reference, examples } = await verifyOptimization();
const href = `/${receipt.prefix}/${reference.route}`;
for (const width of [390, 1280]) for (const javaScriptEnabled of [true, false]) {
  const { browser, context } = await createBrowserContext({ viewport: { width, height: 900 }, javaScriptEnabled },
    responsePolicy({ compatibility: false }));
  try {
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    await page.goto(`https://proof.invalid${href}`);
    assert.equal(await page.locator('h1').innerText(), reference.title);
    for (const flag of ['--native-shrink0', '--experimental-native-size', '--elide-json-cache-arena']) {
      assert.ok((await page.locator('.sl-markdown-content').innerText()).includes(flag));
    }
    const anchors = await page.locator('.sl-markdown-content h2[id]').evaluateAll(nodes => nodes.map(n => n.id));
    for (const anchor of anchors) {
      await page.goto(`https://proof.invalid${href}#${anchor}`);
      assert.equal(await page.locator(`[id="${anchor}"]`).isVisible(), true);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const recipes = page.getByRole('region', { name: 'Native optimization recipes', exact: true });
    await recipes.scrollIntoViewIfNeeded();
    await recipes.focus();
    if (await recipes.evaluate(n => n.scrollWidth > n.clientWidth)) {
      await page.keyboard.press('ArrowRight');
      // Page timers are disabled in no-JavaScript contexts; poll from Node.
      for (let attempt = 0; attempt < 20 && await recipes.evaluate(n => n.scrollLeft) === 0; attempt++) await delay(50);
      assert.ok(await recipes.evaluate(n => n.scrollLeft > 0), 'Keyboard must scroll the recipe table');
    }
    assert.ok(await recipes.locator('tr').last().evaluate(n => n.clientHeight < 300), 'Recipe rows must remain readable');
    await page.goto(`https://proof.invalid/${receipt.prefix}/getting-started/`);
    if (width < 800) {
      await page.getByRole('button', { name: 'Menu', exact: true }).focus();
      await page.keyboard.press('Enter');
    }
    const group = page.locator('#starlight__sidebar details').filter({ has: page.locator('summary', { hasText: /^Reference$/ }) });
    if (await group.getAttribute('open') === null) {
      await group.locator('summary').focus(); await page.keyboard.press('Enter');
    }
    await group.locator(`a[href="${href}"]`).focus(); await page.keyboard.press('Enter');
    await page.waitForURL(`https://proof.invalid${href}`);
    if (javaScriptEnabled) {
      await page.waitForFunction(() => customElements.get('site-search'), null, { timeout: 10000 });
      await page.keyboard.press('Control+k');
      const dialog = page.locator('site-search dialog');
      await dialog.locator('.pagefind-ui__search-input').fill('Native build optimization');
      const result = dialog.locator(`.pagefind-ui__result-link[href="${href}"]`).first();
      await result.waitFor({ state: 'visible' });
      await result.focus(); await page.keyboard.press('Enter');
      await page.waitForURL(`https://proof.invalid${href}`);
    }
    if (process.env.PULSE_SCREENSHOTS === '1' && javaScriptEnabled) {
      const directory = fileURLToPath(new URL('../.pulse-site-preview/', import.meta.url));
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: `${directory}optimization-${width}.png`, fullPage: true });
    }
    for (const example of examples) {
      await page.goto(`https://proof.invalid/${receipt.prefix}/${example.route}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, example.source);
      const link = page.locator(`.sl-markdown-content a[href="${href}"]`).first();
      const panel = await link.evaluate(n => n.closest('[data-example-panel]')?.dataset.examplePanel);
      if (javaScriptEnabled && panel) await page.locator(`[data-example-tab="${panel}"]`).click();
      await link.focus(); await page.keyboard.press('Enter');
      await page.waitForURL(`https://proof.invalid${href}`);
    }
    assert.deepEqual(errors, []); assert.deepEqual(context.cspViolations, []);
    console.log(`Optimization browser: reference/search/navigation and ${examples.length} example links at ${width}px, JavaScript ${javaScriptEnabled}`);
  } finally { await browser.close(); }
}
