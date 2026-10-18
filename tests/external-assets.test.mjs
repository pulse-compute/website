import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { externalizeHtml, externalizeBuild, assertExternalHtml, demoMetaPolicy } from '../scripts/external-assets.mjs';
import { snapshotHtml, snapshotAsset } from '../scripts/exact-snapshot.mjs';
import { responsePolicy } from '../scripts/response-policy.mjs';

test('externalization is deterministic, idempotent and preserves script order, types and inert JSON bytes', () => {
  const data = '{ "sample": "\\u003c", "spaces": [1,  2] }';
  const input = `<head><script>window.theme='dark';</script><style media="screen">body{color:red}</style></head><body><script id="data" type="application/json">${data}</script><script type="module">window.module=true;</script><script>window.after=true;</script></body>`;
  const result = externalizeHtml(input);
  assert.deepEqual(externalizeHtml(input), result);
  assert.deepEqual(externalizeHtml(result.html), { html: result.html, assets: new Map() });
  assert.ok(result.html.includes(`<script id="data" type="application/json">${data}</script>`));
  assert.doesNotMatch(result.html, /\b(?:async|defer)=|<style/);
  assert.match(result.html, /<script type="module" src=/);
  assert.match(result.html, /<link rel="stylesheet"[^>]*media="screen"/);
  assert.deepEqual([...result.assets.values()], ["window.theme='dark';", 'body{color:red}', 'window.module=true;', 'window.after=true;']);
  for (const [path, bytes] of result.assets) assert.ok(path.includes(createHash('sha256').update(bytes).digest('hex')));
});

test('build rejects unsupported or location-dependent executable surfaces', () => {
  for (const html of ['<script>alert(1)</script>', '<style>x{}</style>', '<img onerror="x()">', '<a href="javascript:x()">']) assert.throws(() => assertExternalHtml(html), /Unexpected/);
  for (const html of ['<script type="importmap">{}</script>', '<script>import "./x.js"</script>', '<script>document.currentScript.src</script>', '<style>@import "a.css";</style>', '<style>a{background:url(../x.png)}</style>']) assert.throws(() => externalizeHtml(html), /Unsupported|Location-dependent/);
  assert.doesNotThrow(() => assertExternalHtml('<script type="application/ld+json">{"x":1}</script>'));
});

test('report web variant updates meta policy but preserves the evidence capsule and bridge bytes', () => {
  const original = readFileSync(new URL('./fixtures/demo/arc-report-769a1e5d7f92.html', import.meta.url), 'utf8');
  const result = externalizeHtml(original, { demo: true });
  const data = html => html.match(/<script id="pulse-report-data"[^>]*>(.*?)<\/script>/s)[1];
  assert.equal(data(result.html), data(original));
  assert.ok(result.html.includes(demoMetaPolicy));
  assert.equal(result.assets.size, 3);
  assert.ok([...result.assets.values()].includes(readFileSync(new URL('../src/scripts/report-escape.js', import.meta.url), 'utf8')));
  assert.doesNotMatch(demoMetaPolicy, /sha256|script-src[^;]*unsafe-inline/);
});

test('exact snapshots close new external dependencies; transformation refuses published version trees', () => {
  const result = externalizeHtml('<script>import("/pagefind/pagefind.js")</script><style>body{color:red}</style>');
  const exact = snapshotHtml(result.html, 'v1.2.3');
  for (const path of result.assets.keys()) assert.ok(exact.includes('/v1.2.3' + path));
  assert.equal(snapshotAsset([...result.assets.values()][0], 'v1.2.3'), 'import("/v1.2.3/pagefind/pagefind.js")');
  const root = mkdtempSync(join(tmpdir(), 'pulse-external-'));
  try {
    mkdirSync(join(root, 'v1.0.0-beta.9')); const path = join(root, 'v1.0.0-beta.9/index.html');
    writeFileSync(path, '<script>legacy()</script>');
    assert.throws(() => externalizeBuild(root), /Never transform exact-version/);
    assert.equal(readFileSync(path, 'utf8'), '<script>legacy()</script>');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('current-page policy needs no hashes while compatibility policy stays fixed across code/data changes', () => {
  const current = responsePolicy({ compatibility: false });
  assert.doesNotMatch(current.contentSecurityPolicy, /sha256|script-src[^;]*'unsafe-inline'/);
  assert.match(current.contentSecurityPolicy, /'wasm-unsafe-eval'/);
  const before = responsePolicy();
  const original = readFileSync(new URL('./fixtures/demo/arc-report-769a1e5d7f92.html', import.meta.url), 'utf8');
  const data = original.match(/<script id="pulse-report-data"[^>]*>(.*?)<\/script>/s)[1];
  assert.ok(!before.contentSecurityPolicy.includes(createHash('sha256').update(data).digest('base64')), 'Inert JSON needs no executable allowance');
  externalizeHtml('<script>changedCode()</script><script type="application/json">{"changed":true}</script>');
  assert.deepEqual(responsePolicy(), before);
  assert.equal(before.demoContentSecurityPolicy, before.contentSecurityPolicy.replace("frame-ancestors 'none'", "frame-ancestors 'self'"));
});


test('retained-artifact verification imports without frontend dependencies installed', () => {
  const root = mkdtempSync(join(tmpdir(), 'pulse-delivery-import-'));
  try {
    cpSync(new URL('../scripts/', import.meta.url), join(root, 'scripts'), { recursive: true });
    execFileSync(process.execPath, ['--input-type=module', '-e',
      `await import(${JSON.stringify(pathToFileURL(join(root, 'scripts/artifact.mjs')).href)});`], { cwd: root });
  } finally { rmSync(root, { recursive: true, force: true }); }
});
