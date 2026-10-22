import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import { sha256 } from './source-import.mjs';
import { docsNavigation } from './docs-navigation.mjs';
import { parseHtml, findAll, attribute, textContent, content } from '../tests/html.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(resolve(root, file), 'utf8');
const ids = node => findAll(node, n => attribute(n, 'id') !== undefined).map(n => attribute(n, 'id'));
const tables = node => findAll(node, n => n.tagName === 'table').map(table =>
  findAll(table, n => n.tagName === 'tr').map(row =>
    findAll(row, n => ['th', 'td'].includes(n.tagName)).map(cell => textContent(cell).trim())));

// A focused gate for newer source previews; it does not replace full-site gates.
export async function verifyOptimization() {
  const receipt = JSON.parse(read('.pulse-content/import-manifest.json'));
  assert.equal(receipt.lockSha256, sha256(readFileSync(resolve(root, 'source-lock.json'))));
  const reference = receipt.pages.find(p => p.source === 'docs/reference/native-build-optimization.md');
  assert.ok(reference, 'Select a Pulse source containing the canonical Native optimization reference');
  assert.equal(reference.route, 'reference/native-build-optimization/');
  assert.equal(reference.hiddenInNavigation, false);
  assert.equal(reference.hiddenInSearch, false);
  const href = `/${receipt.prefix}/${reference.route}`;
  const menu = docsNavigation(receipt).find(section => section.label === 'Reference').items;
  assert.equal(menu.findIndex(item => item.link === href),
    menu.findIndex(item => item.link === `/${receipt.prefix}/reference/cli/`) + 1);
  const examples = receipt.pages.filter(p => p.source.startsWith('examples/'));
  const pages = [reference, receipt.pages.find(p => p.source === 'docs/examples.md'), ...examples];
  const renderer = await createMarkdownProcessor({ smartypants: false, syntaxHighlight: false });
  for (const page of pages) {
    const route = `/${receipt.prefix}/${page.route}`;
    const markdown = read(`src/content/docs${route}index.md`).replace(/^---\n[\s\S]*?\n---\n/, '');
    assert.equal(sha256(markdown), page.sha256, `${route}: imported canonical bytes changed`);
    const document = parseHtml(read(`dist${route}index.html`)), body = content(document);
    assert.equal(new Set(ids(document)).size, ids(document).length, `${route}: duplicate IDs`);
    assert.equal(findAll(document, n => n.tagName === 'h1').length, 1, route);
    assert.ok(findAll(document, n => attribute(n, 'href') ===
      `https://github.com/${receipt.repository}/blob/${receipt.commit}/${page.source}`).length, route);
    if (receipt.mode === 'unreleased-preview') assert.ok(textContent(document).includes('Unreleased source preview'));
    assert.ok(findAll(document, n => attribute(n, 'data-pagefind-body') !== undefined).length, route);
    const rendered = parseHtml((await renderer.render(markdown)).code);
    assert.deepEqual(tables(body), tables(rendered), `${route}: canonical table cells changed`);
    if (page !== reference) {
      assert.ok(findAll(body, n => n.tagName === 'a' && attribute(n, 'href') === href).length,
        `${route}: must link to the imported reference`);
      assert.ok(!textContent(body).includes('--experimental-native-'), `${route}: old comparison presentation`);
    }
    for (const link of findAll(body, n => n.tagName === 'a')) {
      const target = attribute(link, 'href');
      if (!target || (!target.startsWith('/') && !target.startsWith('#'))) continue;
      const url = new URL(target, `https://proof.invalid${route}`);
      const file = resolve(root, 'dist', '.' + url.pathname, url.pathname.endsWith('/') ? 'index.html' : '');
      assert.ok(existsSync(file), `${route}: missing ${target}`);
      if (url.hash && file.endsWith('.html')) assert.ok(ids(parseHtml(readFileSync(file, 'utf8')))
        .includes(decodeURIComponent(url.hash.slice(1))), `${route}: missing anchor ${target}`);
    }
  }
  console.log(`Optimization import: ${pages.length} canonical pages, exact table cells, links and provenance at ${receipt.commit}`);
  return { receipt, reference, examples };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await verifyOptimization();
