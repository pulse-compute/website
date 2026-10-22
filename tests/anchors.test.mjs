import test from 'node:test';
import assert from 'node:assert/strict';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import remarkPulse from '../scripts/remark-pulse.mjs';
import { parseHtml, findAll, attribute, textContent } from './html.mjs';

const renderer = await createMarkdownProcessor({ smartypants: false, syntaxHighlight: false,
  remarkPlugins: [[remarkPulse, { receipt: { pages: [], assets: [], sourceAliases: {}, routeAliases: {} },
    includeRetirements: false, referenceLayout: false }]] });
const render = async source => parseHtml((await renderer.render(source)).code);
const ids = document => findAll(document, node => attribute(node, 'id') !== undefined).map(node => attribute(node, 'id'));

for (const separator of ['\n', '\n\n', ' ']) test(`adjacent legacy/canonical anchors retain one target each (${JSON.stringify(separator)})`, async () => {
  const document = await render(`# Config\n\n<a id="nativeoptimization"></a>${separator}<a id="config-profile-nativeoptimization"></a>\n\n### \`<profile>.nativeOptimization\`\n\n### NativeOptimization\n`);
  assert.deepEqual(ids(document), ['config', 'nativeoptimization', 'config-profile-nativeoptimization', 'nativeoptimization-1']);
  const headings = findAll(document, node => node.tagName === 'h3');
  assert.equal(attribute(headings[0], 'id'), 'config-profile-nativeoptimization');
  assert.equal(textContent(headings[0]), '<profile>.nativeOptimization');
});

test('standalone groups, name aliases and ordinary explicit overrides retain their targets', async () => {
  const document = await render('# Title\n\n<a name="old"></a>\n<a id="new"></a>\n\nParagraph.\n\n<a id="override"></a>\n\n## Heading\n\n## Old\n\n```html\n<a id="old"></a>\n```');
  assert.deepEqual(ids(document), ['title', 'old', 'new', 'override', 'old-1']);
});

test('actual duplicate explicit anchors are rejected within and across groups and headings', async () => {
  for (const source of [
    '<a id="same"></a>\n<a name="same"></a>\n\n## Heading',
    '<a id="same"></a>\n\nText\n\n<a id="same"></a>\n\n## Heading',
    '## Same\n\n<a id="same"></a>\n<a id="other"></a>\n\n## Heading',
  ]) await assert.rejects(render(source), /Duplicate explicit anchor/);
});

test('mixed HTML and text is not consumed as an anchor-only group', async () => {
  const document = await render('# Title\n\n<a id="link"></a> visible text\n\n## Heading');
  assert.deepEqual(ids(document), ['title', 'link', 'heading']);
  assert.ok(textContent(document).includes('visible text'));
});

test('anchor normalization does not hide executable HTML from validation', async () => {
  await assert.rejects(render('<a id="old" onclick="alert(1)"></a>\n<a id="new"></a>\n\n## Heading'), /Executable imported HTML rejected/);
});
