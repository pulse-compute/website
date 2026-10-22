import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceCodeBlocks } from '../scripts/source-code-blocks.mjs';

test('only marked examples move Qualify code after Code, preserving every byte and duplicate', () => {
  const fence = value => '```text\n' + value + '\n```\n';
  const markdown = '<!-- pulse-example-template:v1 -->\n' + fence('intro') +
    '## Request and response\n' + fence('request') + fence('response') +
    '## Overview\n' + fence('context') + '## Code\n' + fence('## Not a heading\n  code') +
    '## Inspect\n' + fence('request') + '## Doctor\n' + fence('doctor');
  const canonical = ['intro', 'request', 'response', 'context', '## Not a heading\n  code', 'request', 'doctor'];
  const expected = ['intro', 'context', '## Not a heading\n  code', 'request', 'response', 'request', 'doctor'];
  assert.deepEqual(sourceCodeBlocks('examples/sample/README.md', markdown), expected);
  assert.deepEqual(sourceCodeBlocks('docs/guide.md', markdown), canonical);
  assert.deepEqual(sourceCodeBlocks('examples/sample/README.md', markdown.replace('pulse-example-template:v1', 'legacy')), canonical);
});
