import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const read = name => readFileSync(new URL(`../infra/fastly/${name}.vcl`, import.meta.url), 'utf8');
const digest = text => createHash('sha256').update(text).digest('hex');
// Owner-supplied 2026-10-18 text, with a terminal LF. Protect the narrow
// CSP-only scope; these are source-preservation checks, not VCL execution.
test('issue 19 preserves supplied routing, backend, fetch/cache and error handling', () => {
  for (const [name, expected] of Object.entries({
    vcl_recv: 'e8ef276c08d338abeda3885cd5204a2f64e81bb084fa634ec39d336f3408f464',
    vcl_fetch: '6a707b2209e3da1becab3f8064605cef7de2fc88ee5ec94a5e91f64be615a707',
    vcl_error: '7556a8aa3cac7f4106407fabf9a2937cf2a40b069e13585326196cab5d2fd98f',
  })) assert.equal(digest(read(name)), expected, `${name}: change outside CSP repair`);
});

test('delivery changes only CSP, guarded by the existing original path, status and 404 marker', () => {
  const source = read('vcl_deliver');
  const start = source.indexOf('  # BLOCKED:');
  const end = source.indexOf('  set resp.http.Referrer-Policy');
  assert.ok(start >= 0 && end > start);
  const block = source.slice(start, end);
  assert.match(block, /if \(req\.http\.Pulse-Documentation-Public-Path == "\/demos\/arc-report-769a1e5d7f92\.html" &&\s+req\.http\.Pulse-Documentation-404 != "1" &&\s+\(resp\.status == 200 \|\| resp\.status == 304\)\)/);
  assert.equal([...block.matchAll(/set resp\.http\.Content-Security-Policy = "[^"]+";/g)].length, 2);
  assert.doesNotMatch(block, /req\.url|Pulse-Public-Path|Pulse-Website|return\(|error /);
  const suppliedAssignment = "  set resp.http.Content-Security-Policy = \"default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'\";\n";
  assert.equal(digest(source.slice(0, start) + suppliedAssignment + source.slice(end)),
    'cfbc30e64e3a62c024d66954f88babf776df23fbafb6f0acf9c1781e1b1cb58a',
    'outer marker, non-CSP headers and 404 handling must match supplied delivery');
});
