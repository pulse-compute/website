import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const read = name => readFileSync(new URL(`../infra/fastly/${name}.vcl`, import.meta.url), 'utf8');
const digest = text => createHash('sha256').update(text).digest('hex');
const policy = JSON.parse(readFileSync(new URL('../infra/fastly/response-policy.owner-2026-10-18.json', import.meta.url)));
// Owner-supplied 2026-10-18 text, with a terminal LF. Protect the narrow
// CSP-only scope; these are source-preservation checks, not VCL execution.
test('issue 19 preserves supplied routing, backend, fetch/cache and error handling', () => {
  for (const [name, expected] of Object.entries({
    vcl_recv: 'e8ef276c08d338abeda3885cd5204a2f64e81bb084fa634ec39d336f3408f464',
    vcl_fetch: '6a707b2209e3da1becab3f8064605cef7de2fc88ee5ec94a5e91f64be615a707',
    vcl_error: '7556a8aa3cac7f4106407fabf9a2937cf2a40b069e13585326196cab5d2fd98f',
  })) assert.equal(digest(read(name)), expected, `${name}: change outside CSP repair`);
});

test('delivery uses the supplied policy values, which cover the immutable demo bytes', () => {
  const assignments = [...read('vcl_deliver').matchAll(/set resp\.http\.Content-Security-Policy = "([^"]+)";/g)].map(match => match[1]);
  assert.deepEqual(assignments, [policy.demoContentSecurityPolicy, policy.contentSecurityPolicy]);
  assert.equal(policy.demoContentSecurityPolicy,
    policy.contentSecurityPolicy.replace("frame-ancestors 'none'", "frame-ancestors 'self'"));
  const demo = readFileSync(new URL('./fixtures/demo/arc-report-769a1e5d7f92.html', import.meta.url), 'utf8');
  assert.equal(digest(demo), '769a1e5d7f92fd72a96d0b2aec29a55b519f1a2eb0e06c36146953b8943b5b74');
  for (const [tag, directive] of [['script', 'script-src'], ['style', 'style-src']]) {
    const tokens = policy.demoContentSecurityPolicy.split(';').map(part => part.trim()).find(part => part.startsWith(directive + ' '));
    assert.ok(tokens);
    if (tag === 'script') assert.doesNotMatch(tokens, /'unsafe-inline'|'unsafe-eval'/);
    for (const match of demo.matchAll(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)<\\/${tag}>`, 'g'))) {
      if (!match[2] || /type="application\/json"/.test(match[1])) continue;
      const token = `'sha256-${createHash('sha256').update(match[2]).digest('base64')}'`;
      assert.ok(tokens.includes(token), `${tag} block missing from supplied CSP`);
    }
  }
});

test('delivery changes only CSP, guarded by the existing original path, status and 404 marker', () => {
  const source = read('vcl_deliver');
  const start = source.indexOf('  # BLOCKED:');
  const end = source.indexOf('  set resp.http.Referrer-Policy');
  assert.ok(start >= 0 && end > start);
  const block = source.slice(start, end);
  assert.match(block, /if \(req\.http\.Pulse-Documentation-Public-Path ~ \{"[^"\n]+"\} &&\s+req\.http\.Pulse-Documentation-404 != "1" &&\s+\(resp\.status == 200 \|\| resp\.status == 304\)\)/);
  assert.equal([...block.matchAll(/set resp\.http\.Content-Security-Policy = "[^"]+";/g)].length, 2);
  assert.doesNotMatch(block, /req\.url|Pulse-Public-Path|Pulse-Website|return\(|error /);
  const suppliedAssignment = "  set resp.http.Content-Security-Policy = \"default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'\";\n";
  assert.equal(digest(source.slice(0, start) + suppliedAssignment + source.slice(end)),
    'cfbc30e64e3a62c024d66954f88babf776df23fbafb6f0acf9c1781e1b1cb58a',
    'outer marker, non-CSP headers and 404 handling must match supplied delivery');
});

test('demo policy matches HTML paths under demos without filename or hash assumptions', () => {
  const extract = source => {
    const match = source.match(/Public-Path ~ \{"([^"\n]+)"\}/);
    assert.ok(match, 'VCL long-string path matcher');
    assert.ok(match[1].endsWith('\\z'), 'strict PCRE end anchor');
    // JavaScript lacks PCRE \z; use its strict end-of-input equivalent.
    return { pattern: match[1], regex: new RegExp(match[1].slice(0, -2) + '(?![\\s\\S])') };
  };
  const supplied = extract(read('vcl_deliver'));
  assert.equal(extract(read('response-policy')).pattern, supplied.pattern);
  for (const path of [
    '/demos/arc-report-769a1e5d7f92.html',
    '/demos/arc-report-2ffbdeb839a1.html',
    '/demos/anything.html', '/demos/nested/new-viewer.html',
  ]) assert.ok(supplied.regex.test(path), path);
  for (const path of [
    '/', '/latest/demo.html', '/other/demos/demo.html', '/demos-other/demo.html',
    '/demos/', '/demos/demo.js', '/demos/demo.png', '/demos/demo.HTML',
    '/demos/demo.html.js', '/demos/demo.html/extra', '/demos/demo.html\n',
    '/demos/demo.html?spoof.html', '/demos/demo.html#spoof.html',
  ]) assert.equal(supplied.regex.test(path), false, path);
  assert.match(read('vcl_recv'), /set req\.http\.Pulse-Documentation-Public-Path = req\.url\.path;/);
  for (const [url, expected] of [
    ['/demos/anything.html?download=1', true],
    ['/demos/anything.js?name=demo.html', false],
    ['/elsewhere?name=/demos/demo.html', false],
  ]) assert.equal(supplied.regex.test(new URL(url, 'https://example.test').pathname), expected, url);
});
