import test from 'node:test';
import assert from 'node:assert/strict';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import remarkPulse from '../scripts/remark-pulse.mjs';
const receipt = { prefix: 'preview', pages: [], assets: [], sourceAliases: {}, routeAliases: {} };
test('responsive package styling applies only to the canonical three-column chooser', async () => {
  const processor = await createMarkdownProcessor({ remarkPlugins: [[remarkPulse, { receipt, includeRetirements: false }]] });
  for (const [source, header, expected] of [
    ['docs/packages/README.md', 'Package | Purpose | When to use', true],
    ['docs/packages/README.md', 'Package on npm | Guide | Support tier', false],
    ['docs/guides/routing.md', 'Package | Purpose | When to use', false],
  ]) {
    const rendered = await processor.render(`| ${header} |\n|---|---|---|\n| name | purpose | audience |`, { frontmatter: { pulseSource: source } });
    assert.equal(rendered.code.includes('pulse-package-index'), expected);
    for (const value of ['name', 'purpose', 'audience']) assert.ok(rendered.code.includes(value));
  }
});
