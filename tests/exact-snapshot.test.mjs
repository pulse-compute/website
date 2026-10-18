import test from 'node:test';
import assert from 'node:assert/strict';
import { snapshotHtml, snapshotAsset } from '../scripts/exact-snapshot.mjs';
test('exact snapshot pins navigation/assets/aliases without changing code examples or historical links', () => {
  const result = snapshotHtml('<a href="/latest/guide/?q=x#one">guide</a><img src="/latest/a.png"><script src="/_astro/a.js"></script><link href="/favicon.svg"><pre><code>"/latest/guide/"</code></pre><a href="https://pulsecompute.io/v1.0.0-beta.7/">old</a><details class="pulse-versions"><summary>1.2.3 · latest</summary></details><meta http-equiv="refresh" content="0;url=/latest/guide/">', 'v1.2.3');
  assert.match(result, /href="\/v1.2.3\/guide\/\?q=x#one"/);
  assert.match(result, /src="\/v1.2.3\/_astro\/a.js"/);
  assert.match(result, /href="\/v1.2.3\/favicon.svg"/);
  assert.match(result, /<code>"\/latest\/guide\/"<\/code>/);
  assert.match(result, /https:\/\/pulsecompute.io\/v1.0.0-beta.7\//);
  assert.match(result, /exact release/); assert.match(result, /url=\/v1.2.3\/guide\//);
  assert.equal(snapshotAsset('import(`/pagefind/pagefind.js`);url("/_astro/a.woff")', 'v1.2.3'), 'import(`/v1.2.3/pagefind/pagefind.js`);url("/v1.2.3/_astro/a.woff")');
});
