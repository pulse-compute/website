// Maintainer-only copy refresh. Preserve the original evidence capsule and
// published fixture bytes; render new previews under new content-derived names.
import assert from 'node:assert/strict';
import { selectDarkReportTheme } from './report-preview.mjs';
import { externalizeHtml, writeAssets } from './external-assets.mjs';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
const root = fileURLToPath(new URL('../', import.meta.url));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const original = readFileSync(resolve(root, 'tests/fixtures/demo/arc-report-769a1e5d7f92.html'), 'utf8');
assert.equal(digest(original), '769a1e5d7f92fd72a96d0b2aec29a55b519f1a2eb0e06c36146953b8943b5b74');
const dataPattern = /(<script id="pulse-report-data"[^>]*>)(.*?)(<\/script>)/s;
const data = original.match(dataPattern)[2];
let html = original.replace(dataPattern, '$1__ORIGINAL_CAPSULE__$3')
  .replaceAll('ARC · nw/arc', 'Chat App · illustrative application')
  .replaceAll('current ARC repository', 'reference application repository')
  .replace(/\bARC\b/g, 'Chat App');
// Data-driven prose is display copy; raw capsule/provenance and technical IDs
// remain verbatim in pre/code blocks, exports, links and filtering inputs.
html = html.replace('  function el(tag, attrs={}, ...children) {', `  const displayCopy = value => String(value)
    .replace('Inspired by ARC features, not collected from nw/arc.', 'Hand-authored example; not collected from a live application.')
    .replace(/\\bARC\\b/g, 'Chat App');
  function el(tag, attrs={}, ...children) {`)
  .replace('document.createTextNode(String(child))', "document.createTextNode(tag==='pre'||tag==='code'?String(child):displayCopy(child))")
  .replace('__ORIGINAL_CAPSULE__', data);
assert.equal(html.match(dataPattern)[2], data, 'Evidence capsule must remain byte-identical');
const oldScript = [...original.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1];
const newScript = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1];
const cspHash = value => createHash('sha256').update(value).digest('base64');
html = html.replace(`'sha256-${cspHash(oldScript)}'`, `'sha256-${cspHash(newScript)}'`);
const manifestPath = resolve(root, 'src/data/demo-assets.json');
const previous = JSON.parse(readFileSync(manifestPath));
const web = externalizeHtml(html, { demo: true });
html = web.html;
writeAssets(resolve(root, 'public'), web.assets);
const reportHash = digest(html), reportPath = `/demos/arc-report-${reportHash.slice(0, 12)}.html`;
writeFileSync(resolve(root, 'public', '.' + reportPath), html);
const assets = [];
const browser = await chromium.launch({ executablePath: process.env.PULSE_BROWSER_EXECUTABLE || undefined });
try {
  for (const [role, width, height] of [['arc-report-desktop', 1234, 1147], ['arc-report-mobile', 430, 1184]]) {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.route('https://preview.invalid/**', route => {
      const path = new URL(route.request().url()).pathname;
      return route.fulfill({ body: web.assets.get(path) || html, contentType: path.endsWith('.js') ? 'application/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html' });
    });
    await page.goto('https://preview.invalid/');
    await selectDarkReportTheme(page);
    const bytes = await page.screenshot(), sha256 = digest(bytes);
    const path = `/demos/${role}-${sha256.slice(0, 12)}.png`;
    writeFileSync(resolve(root, 'public', '.' + path), bytes);
    assets.push({ role, sourceSha256: reportHash, transform: 'chat-app-viewer-screenshot.v2', theme: 'dark', renderer: `Chromium ${browser.version()}`, width, height, path, sha256, bytes: bytes.length });
    await page.close();
  }
} finally { await browser.close(); }
assets.push({ ...previous.assets.find(a => a.role === 'arc-report'), transform: 'sandbox-escape-bridge.v1+chat-app-copy.v1+external-assets.v1',
  dataSha256: digest(data), path: reportPath, sha256: reportHash, bytes: Buffer.byteLength(html) });
for (const old of previous.assets) if (!assets.some(a => a.path === old.path)) rmSync(resolve(root, 'public', '.' + old.path), { force: true });
writeFileSync(manifestPath, JSON.stringify({ ...previous, label: 'Chat App design fixture · Illustrative data, not measured production results', assets }, null, 2) + '\n');
console.log(JSON.stringify({ reportPath, scriptHash: cspHash(newScript), dataSha256: digest(data) }));
