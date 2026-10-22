import test from 'node:test';
import assert from 'node:assert/strict';
import { referencePresentation } from '../scripts/reference-presentation.mjs';
const heading = (value, depth, id) => ({ type: 'heading', depth, data: { hProperties: { id } }, children: [{type:'text',value}] });
test('reference folding preserves every original node and anchor; unrelated pages remain unchanged', () => {
  for (const source of ['API.md', 'docs/reference/diagnostics.md', 'docs/reference/environment.md']) {
    const depth = source === 'API.md' ? 2 : 3;
    const nodes = [heading('Entry',depth,'stable-entry'),{type:'paragraph',children:[{type:'text',value:'Critical limitation'}]},{type:'code',lang:'ts',value:'const example = true;'}];
    const tree = {children:structuredClone(nodes)};
    referencePresentation(tree,source);
    assert.deepEqual(tree.children.filter(n=>n.type!=='html'),nodes);
    assert.equal(tree.children.filter(n=>n.type==='html' && n.value.includes('<summary>')).length,1);
  }
  const tree={children:[heading('Other',2,'other')]}, before=structuredClone(tree);
  referencePresentation(tree,'docs/guides/routing.md'); assert.deepEqual(tree,before);
});

test('optimization recipes retain their cells and headings in a keyboard scroll region', () => {
  const nodes = [heading('Choose a recipe', 2, 'choose-a-recipe'),
    { type: 'table', children: [{ type: 'tableRow', children: [{ type: 'tableCell', children: [{ type: 'text', value: 'Default' }] }] }] }];
  const tree = { children: structuredClone(nodes) };
  referencePresentation(tree, 'docs/reference/native-build-optimization.md');
  assert.deepEqual(tree.children.filter(node => node.type !== 'html'), nodes);
  assert.ok(tree.children.some(node => node.type === 'html'
    && node.value.includes('role="region"') && node.value.includes('tabindex="0"')));
});
