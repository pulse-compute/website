import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
// Maintainer-only regeneration. Read the original supplied concept explicitly;
// normal builds consume reviewed, hash-named assets without this large input.
const root = fileURLToPath(new URL('../', import.meta.url));
const source = process.argv[2];
if (!source) throw new Error('Usage: node scripts/prepare-demo.mjs /path/to/Pulse-Landing-Refresh-Concept-v5.html');
const concept = readFileSync(resolve(source));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
assert.equal(digest(concept), 'd2edf3b0c765014bc02d4e038e1ea6c973bf037cfc9740065acea422a2c68d58', 'Wrong concept input');
const text = concept.toString('utf8');
const images = [...text.matchAll(/src="data:image\/png;base64,([^"]+)"/g)].map((match) => Buffer.from(match[1], 'base64'));
assert.equal(images.length, 2);
const original = Buffer.from(/<script id="embedded-report"[^>]*>(.*?)<\/script>/s.exec(text)[1], 'base64');
const bridge = readFileSync(resolve(root, 'src/scripts/report-escape.js'), 'utf8');
const cspHash = createHash('sha256').update(bridge).digest('base64');
const report = original.toString('utf8').replace("script-src 'sha256-CSpPWJOYvVljJQyslqVnQrwdOV/teYxMHwMA02B/yEw='", `script-src 'sha256-CSpPWJOYvVljJQyslqVnQrwdOV/teYxMHwMA02B/yEw=' 'sha256-${cspHash}'`)
  .replace('</body>', `<script>${bridge}</script>\n</body>`);
assert.notEqual(report, original.toString('utf8'));
const assets = images.map((bytes, index) => ({ role: index ? 'arc-report-mobile' : 'arc-report-desktop', bytes,
  sourceSha256: digest(bytes), width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }));
assets.push({ role: 'arc-report', bytes: Buffer.from(report), sourceSha256: digest(original), transform: 'sandbox-escape-bridge.v1' });
const dataOf = (html) => /<script id="pulse-report-data"[^>]*>(.*?)<\/script>/s.exec(html)[1];
assert.equal(dataOf(report), dataOf(original.toString('utf8')), 'Fixture evidence must remain unchanged');
const reportDataSha256 = digest(dataOf(report));
const previous = JSON.parse(readFileSync(resolve(root, 'src/data/demo-assets.json')));
assets.at(-1).dataSha256 = reportDataSha256;
const metadata = assets.map(({ bytes, ...info }) => {
  const sha256 = digest(bytes);
  const path = `/demos/${info.role}-${sha256.slice(0, 12)}.${info.role === 'arc-report' ? 'html' : 'png'}`;
  writeFileSync(resolve(root, 'public', '.' + path), bytes);
  return { ...info, path, sha256, bytes: bytes.length };
});
for (const old of previous.assets) if (!metadata.some((asset) => asset.path === old.path)) rmSync(resolve(root, 'public', '.' + old.path));
writeFileSync(resolve(root, 'src/data/demo-assets.json'), JSON.stringify({ ...previous, assets: metadata }, null, 2) + '\n');
console.log('Extracted two original screenshots and the report with a hash-allowed sandbox Escape bridge.');
// Apply the current display-copy revision; raw capsule provenance is retained.
await import('./prepare-chat-app-demo.mjs');
