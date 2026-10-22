import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBrowserContext } from './browser-context.mjs';
import { examplePresentation } from './example-presentation.mjs';
import { hash } from './example-reports.mjs';
import { responsePolicy } from './response-policy.mjs';
const receipt = JSON.parse(readFileSync(new URL('../.pulse-content/import-manifest.json', import.meta.url)));
const reports = JSON.parse(readFileSync(new URL('../.pulse-content/example-reports.json', import.meta.url)));
const pages = receipt.pages.filter(p => p.source.startsWith('examples/') && readFileSync(new URL(`../src/content/docs/${receipt.prefix}/${p.route}index.md`, import.meta.url), 'utf8').includes('<!-- pulse-example-template:v1 -->'));
const fixture = !pages.length;
// CI's released beta.9 source predates the templates. Exercise the same producer
// and client with an explicitly synthetic four-view fixture, never a fake report.
const nodes = ['Request and response', 'Code', 'Inspect', 'Doctor'].map(value => ({ type: 'heading', depth: 2, data: { hProperties: { id: value.toLowerCase().replaceAll(' ', '-') } }, children: [{ type: 'text', value }] }));
const tree = { children: nodes };
examplePresentation(tree, 'examples/browser-fixture/README.md', '<!-- pulse-example-template:v1 -->', { reports: [] });
const fixtureHtml = '<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/example-views-test.css"></head><body>' + tree.children.map(n => n.type === 'html' ? n.value : `<h2 id="${n.data.hProperties.id}">${n.children[0].value}</h2><p>Browser test fixture</p>`).join('') + '<script type="module" src="/example-views-test.js"></script></body></html>';
const testPages = fixture ? [{ route: 'example-views-test/', source: 'fixture' }] : pages;
for (const width of [390, 1280]) {
  for (const javaScriptEnabled of [true, false]) {
    const { browser, context } = await createBrowserContext({ viewport: { width, height: 1000 }, javaScriptEnabled }, responsePolicy({ compatibility: false }));
    try {
      if (fixture) {
        await context.route('**/example-views-test/', route => route.fulfill({ body: fixtureHtml, contentType: 'text/html', headers: { 'Content-Security-Policy': responsePolicy({ compatibility: false }).contentSecurityPolicy } }));
        for (const [path, file, contentType] of [['js', 'src/scripts/example-views.js', 'application/javascript'], ['css', 'src/styles/docs.css', 'text/css']]) await context.route(`**/example-views-test.${path}`, route => route.fulfill({ body: readFileSync(new URL('../' + file, import.meta.url)), contentType }));
      }
      const page = await context.newPage(), errors = [], badResponses = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('response', response => { if (response.status() >= 400) badResponses.push(response.url()); });
      for (const entry of testPages) {
        const url = `https://proof.invalid/${fixture ? '' : receipt.prefix + '/'}${entry.route}`;
        await page.goto(url);
        const group = page.locator('[data-example-views]'), panels = group.locator('[data-example-panel]');
        const report = reports.reports.find(r => r.source === entry.source);
        const count = report ? 5 : 4;
        assert.deepEqual(await group.locator('[data-example-tab]').allTextContents(), ['Code', 'Qualify', 'Inspect', 'Doctor', ...(report ? ['Report'] : [])]);
        assert.equal(await group.locator('[data-example-panel=qualify] h2').textContent(), 'Request and response');
        assert.equal(await panels.count(), count);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${entry.source} overflow at ${width}`);
        if (!javaScriptEnabled) {
          for (const panel of await panels.all()) assert.equal(await panel.isVisible(), true);
          assert.equal(await group.locator('[data-example-tabs]').isVisible(), false);
          assert.equal(await group.locator('iframe[src]').count(), 0);
          if (report) assert.equal(await group.locator('[data-report-open]').isVisible(), true);
          continue;
        }
        const tabs = group.getByRole('tab');
        await tabs.first().waitFor();
        const exclusive = async index => {
          for (let i = 0; i < count; i++) {
            assert.equal(await panels.nth(i).isVisible(), i === index);
            assert.equal(await tabs.nth(i).getAttribute('aria-selected'), String(i === index));
            assert.equal(await tabs.nth(i).getAttribute('tabindex'), i === index ? '0' : '-1');
          }
        };
        await exclusive(0);
        await tabs.nth(1).click(); await exclusive(1);
        assert.equal(new URL(page.url()).hash, '#request-and-response');
        await page.goBack(); await exclusive(0);
        await page.goForward(); await exclusive(1);
        await page.goto(url); await exclusive(0);
        await tabs.first().focus();
        await page.keyboard.press('ArrowRight'); await exclusive(1);
        assert.equal(await tabs.nth(1).evaluate(n => n === document.activeElement), true);
        await page.keyboard.press('End'); await exclusive(count - 1);
        await page.keyboard.press('Home'); await exclusive(0);
        await page.keyboard.press('ArrowLeft'); await exclusive(count - 1);
        for (let repeat = 0; repeat < 3; repeat++) for (let i = 0; i < count; i++) { await tabs.nth(i).click(); await exclusive(i); }
        assert.equal(await group.locator('iframe[src]').count(), 0, 'Report must not load during tab switching');
        const anchors = await panels.evaluateAll(list => list.flatMap((panel, index) => [...panel.querySelectorAll('h2[id],h3[id],a[id]')].map(n => ({ id: n.id, index }))));
        for (const anchor of anchors) {
          await page.goto(url + '#' + anchor.id);
          await exclusive(anchor.index);
        }
        if (report) {
          await page.goto(url + '#report'); await exclusive(count - 1);
          let viewerRequests = 0;
          const onRequest = request => { if (new URL(request.url()).pathname === report.path) viewerRequests++; };
          page.on('request', onRequest);
          await group.locator('[data-report-load]').click();
          const frame = page.frameLocator('[data-report-frame]');
          await frame.locator('#app-name').filter({ hasText: /\S/ }).waitFor({ timeout: 30000 });
          assert.ok((await frame.locator('#sidebar-app').innerText()).length);
          assert.equal(hash(await frame.locator('#pulse-report-data').textContent()), report.payloadSha256);
          await frame.locator('#raw-button').click();
          assert.equal(await frame.locator('#modal').isVisible(), true);
          // Focusing the dialog may scroll the outer page. Bring the embedded
          // viewport back into view before interacting with its fixed controls.
          await group.locator('[data-report-frame]').scrollIntoViewIfNeeded();
          await frame.locator('#modal-close').click();
          await group.getByRole('button', { name: 'Focus report', exact: true }).click();
          assert.equal(await group.locator('iframe').evaluate(n => n === document.activeElement), true);
          assert.equal(await group.locator('iframe').getAttribute('sandbox'), 'allow-scripts allow-downloads');
          for (let i = 0; i < 3; i++) { await tabs.first().click(); await tabs.last().click(); }
          assert.equal(viewerRequests, 1, 'Repeated switches must reuse the viewer');
          const popupPromise = context.waitForEvent('page'); await group.locator('[data-report-open]').click();
          const popup = await popupPromise; await popup.waitForLoadState();
          await popup.locator('#app-name').filter({ hasText: /\S/ }).waitFor();
          assert.equal(new URL(popup.url()).pathname, report.path);
          await popup.close(); page.off('request', onRequest);
          assert.ok((await group.locator('[data-example-report]').innerText()).includes(receipt.commit.slice(0, 12)));
        }
      }
      assert.deepEqual(errors, []); assert.deepEqual(badResponses, []); assert.deepEqual(context.cspViolations, []);
      console.log(`Example views: ${testPages.length} pages at ${width}px, JavaScript ${javaScriptEnabled}, ${fixture ? 'synthetic controls only' : reports.reports.length + ' real reports'}`);
    } finally { await browser.close(); }
  }
}
