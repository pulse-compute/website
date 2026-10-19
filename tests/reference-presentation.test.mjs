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
