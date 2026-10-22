import assert from 'node:assert/strict';
import { createBrowserContext } from './browser-context.mjs';
export async function checkReferenceBrowser(prefix) {
  for (const javaScriptEnabled of [true, false]) for (const width of [1440, 390, 320]) {
    const { browser, context } = await createBrowserContext({viewport:{width,height:900},javaScriptEnabled});
    try {
      const page=await context.newPage();
      for (const [route,anchor] of [['api/','ctxfetch'],['reference/diagnostics/','pulse-build-out-unsafe'],['reference/environment/','pulse-profile']]) {
        await page.goto(`https://proof.invalid${prefix}${route}#${anchor}`);
        const entry=page.locator('.pulse-reference-entry').filter({has:page.locator(`[id="${anchor}"]`)});
        assert.equal(await entry.count(),1);
        const summary=entry.locator('summary'); await summary.focus();
        if (await entry.getAttribute('open') === null) await page.keyboard.press('Enter');
        assert.equal(await entry.getAttribute('open'),'');
        assert.ok((await entry.innerText()).length>100);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${route} ${width}px overflow`);
        if (route.includes('environment')) {
          const names=await page.locator('.pulse-reference-entry summary').allTextContents();
          assert(names.findIndex(n=>n.includes('PULSE_PROFILE'))<names.findIndex(n=>n.includes('PULSE_FASTLY_BIN')));
        }
      }
      await page.goto(`https://proof.invalid${prefix}reference/project-config/`);
      // New canonical references carry legacy aliases before explicit heading
      // IDs; the published beta.9 reference predates that source structure.
      if (await page.locator('#config-profile-nativeoptimization').count()) {
        for (const [legacy, canonical] of [['nativeoptimization', 'config-profile-nativeoptimization'],
          ['outdir', 'config-profile-outdir'], ['devhost', 'config-profile-dev-host']]) {
          assert.equal(await page.locator(`[id="${legacy}"]`).count(), 1);
          assert.equal(await page.locator(`h3[id="${canonical}"]`).count(), 1);
          const link = page.locator(`.sl-markdown-content table a[href="#${canonical}"]`).first();
          await link.focus(); await page.keyboard.press('Enter');
          // Keyboard activation can finish before fragment navigation commits.
          // Wait for the exact destination while retaining the URL assertion.
          await page.waitForURL(`https://proof.invalid${prefix}reference/project-config/#${canonical}`);
          assert.equal(new URL(page.url()).hash, `#${canonical}`);
          await page.goto(`https://proof.invalid${prefix}reference/project-config/#${legacy}`);
          assert.equal(await page.locator(':target').getAttribute('id'), legacy);
        }
        const allIds = await page.locator('[id]').evaluateAll(nodes => nodes.map(node => node.id));
        assert.equal(new Set(allIds).size, allIds.length, 'project-config IDs must be unique');
      }
      assert.deepEqual(context.cspViolations,[]);
    } finally { await browser.close(); }
  }
}
