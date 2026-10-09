import test from 'node:test';
import assert from 'node:assert/strict';
import { landingData } from '../scripts/landing-data.mjs';
const fixture = () => ({
  lock: { tag: 'v1.2.3' }, receipt: { mode: 'published', prefix: 'latest', commit: 'a'.repeat(40) },
  manifest: { releaseVersion: '1.2.3', license: 'Apache-2.0', packages: [
    { name: '@pulse-compute/cli', role: 'public-cli', version: '1.2.3', entryPoints: ['pulse binary'] },
    { name: '@pulse-compute/pulse', version: '1.2.3', entryPoints: ['@pulse-compute/pulse'] },
  ], runtimeTargets: [{ id: 'fastly', label: 'Fastly Compute', mode: 'execute-and-build' }, { id: 'node', label: 'Node', mode: 'execute' }] },
  pages: [{ source: 'examples/01-hello-json/README.md', sha256: 'hash', markdown: "# Hello JSON\n<!-- pulse-doc-source: examples/01-hello-json/src/index.ts -->\n```ts\nimport { Pulse } from '@pulse-compute/pulse'\n```\n" }, { source: 'examples/12-pulse-context-mcp/README.md' }],
});
test('landing command, target labels and unchanged handler derive from selected inputs', () => {
  const data = landingData(fixture());
  assert.equal(data.installCommand, 'npm install -g @pulse-compute/cli@1.2.3');
  assert.equal(data.targets[0].label, 'Fastly Compute');
  assert.equal(data.example.code, "import { Pulse } from '@pulse-compute/pulse'");
});
test('unreleased versions cannot become installation commands or released labels', () => {
  const input = fixture(); input.receipt.mode = 'unreleased-preview'; input.receipt.prefix = 'preview';
  input.manifest.releaseVersion = '1.3.0-beta.1'; input.manifest.packages.forEach((pkg) => { pkg.version = input.manifest.releaseVersion; });
  const data = landingData(input);
  assert.equal(data.installCommand, null); assert.equal(data.versionLabel, 'Unreleased preview');
  assert.equal(data.publishedQuickstart, 'https://pulsecompute.io/v1.2.3/getting-started/');
});
test('missing, incompatible or unbound product facts fail before replacing content', () => {
  for (const mutate of [
    (input) => { input.manifest.packages[0].version = '2.0.0'; },
    (input) => { input.manifest.packages = []; },
    (input) => { input.manifest.runtimeTargets[0].mode = 'compile'; },
    (input) => { input.pages[0].markdown = '# No bound handler'; },
    (input) => { input.pages.pop(); },
  ]) { const input = fixture(); mutate(input); assert.throws(() => landingData(input)); }
});
