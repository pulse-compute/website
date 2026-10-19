import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createBrowserContext } from './browser-context.mjs';

export async function checkDesktopToc(prefix) {
  const screenshot = async (page, name) => {
    if (process.env.PULSE_SCREENSHOTS !== '1') return;
    await mkdir(new URL('../.pulse-site-preview/', import.meta.url), { recursive: true });
    await page.screenshot({ path: new URL(`../.pulse-site-preview/toc-${name}.png`, import.meta.url).pathname });
  };
  for (const width of [1152, 1440, 1920]) {
    const { browser, context } = await createBrowserContext({ viewport: { width, height: 1000 }, reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      await page.goto(`https://proof.invalid${prefix}getting-started/`);
      const toggle = page.locator('[data-toc-toggle]');
      const toc = page.locator('.right-sidebar-container');
      await toggle.waitFor({ state: 'visible' });
      assert.equal(await toggle.getAttribute('aria-controls'), await toc.getAttribute('id'));
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
      const article = page.locator('.main-pane .sl-markdown-content');
      const code = article.locator('.expressive-code').first();
      const original = { article: (await article.boundingBox()).width, code: (await code.boundingBox()).width };
      if (width === 1440) await screenshot(page, 'expanded-desktop');
      await toggle.focus(); await page.keyboard.press('Enter');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
      assert.equal(await toggle.innerText(), 'Show contents');
      assert.equal(await toc.isVisible(), false);
      assert.equal(await toggle.evaluate(node => node === document.activeElement), true, 'focus stays on restore control');
      assert((await article.boundingBox()).width > original.article + 100, 'article uses reclaimed column');
      assert((await code.boundingBox()).width > original.code + 100, 'code uses reclaimed column');
      assert((await article.boundingBox()).width <= 1025, 'wide layout retains a readable maximum');
      assert.notEqual(await article.locator('p').first().evaluate(node => getComputedStyle(node).maxInlineSize), 'none');
      if (width === 1440) await screenshot(page, 'collapsed-desktop');
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      assert.equal(await toggle.isVisible(), true);
      assert((await toggle.boundingBox()).y < 150, 'restore stays near the top while scrolling');
      await page.keyboard.press('Space');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
      assert.equal(await toc.isVisible(), true);
      for (let i = 0; i < 4; i++) await toggle.click();
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true', 'repeated toggles return to initial state');
      await toggle.click();
      await page.goto(`https://proof.invalid${prefix}guides/json-schemas/`);
      await toggle.waitFor({ state: 'visible' });
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false', 'preference survives navigation');
      await page.reload();
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false', 'preference survives reload');
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(await toggle.isVisible(), false);
      const mobile = page.locator('#starlight__mobile-toc');
      await mobile.locator('summary').click();
      const destination = await mobile.locator('.dropdown a').nth(1).getAttribute('href');
      await mobile.locator('.dropdown a').nth(1).click();
      assert.equal(new URL(page.url()).hash, destination);
      await page.setViewportSize({ width, height: 1000 });
      assert.equal(await toggle.innerText(), 'Show contents');
      await toggle.click();
      const link = toc.locator('.right-sidebar-panel a').nth(1), hash = await link.getAttribute('href');
      await link.click(); assert.equal(new URL(page.url()).hash, hash, 'restored TOC links still navigate');
      const heading = await page.locator(hash).boundingBox(), toolbar = await page.locator('[data-toc-toolbar]').boundingBox();
      assert(heading.y >= toolbar.y + toolbar.height, 'sticky toolbar must not cover the anchor destination');
      await toggle.click();
      await page.goto(`https://proof.invalid${prefix}guides/json-schemas/${hash}`);
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
      const directHeading = await page.locator(hash).boundingBox(), directToolbar = await page.locator('[data-toc-toolbar]').boundingBox();
      assert(directHeading.y >= directToolbar.y + directToolbar.height, 'direct hash navigation remains visible when collapsed');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.deepEqual(errors, []); assert.deepEqual(context.cspViolations, []);
    } finally { await browser.close(); }
  }
  for (const javaScriptEnabled of [true, false]) for (const width of [390, 768, 1024, 1440]) {
    const { browser, context } = await createBrowserContext({ viewport: { width, height: 1000 }, javaScriptEnabled });
    try {
      await context.addInitScript(() => localStorage.setItem('pulse.toc.collapsed', 'true'));
      const page = await context.newPage(); await page.goto(`https://proof.invalid${prefix}getting-started/`);
      if (width < 1152 || !javaScriptEnabled) assert.equal(await page.locator('[data-toc-toggle]').isVisible(), false);
      if (width < 1152) {
        const summary = page.locator('#starlight__mobile-toc summary'); await summary.click();
        assert.equal(await page.locator('#starlight__mobile-toc').getAttribute('open'), '');
      } else if (!javaScriptEnabled) assert.equal(await page.locator('.right-sidebar-container').isVisible(), true, 'no-JS desktop keeps native TOC');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      if (width === 390 && javaScriptEnabled) await screenshot(page, 'mobile');
    } finally { await browser.close(); }
  }
  // Optional browser storage must not disable the control.
  const { browser, context } = await createBrowserContext({ viewport: { width: 1440, height: 1000 } });
  try {
    await context.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage unavailable'); } }));
    const page = await context.newPage(); await page.goto(`https://proof.invalid${prefix}getting-started/`);
    const toggle = page.locator('[data-toc-toggle]'); await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false'); await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  } finally { await browser.close(); }
  console.log('Desktop TOC: width reclamation, keyboard/focus, sticky restore, repeated toggles, navigation/reload, storage fallback and mobile/no-JS passed.');
}
