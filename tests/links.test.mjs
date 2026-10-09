import test from 'node:test';
import assert from 'node:assert/strict';
import { createLinkResolver } from '../scripts/source-links.mjs';
const receipt = { prefix: 'latest', repository: 'pulse-compute/pulse', commit: 'a'.repeat(40),
  pages: [{source:'API.md',route:'api/'},{source:'docs/guides/events.md',route:'guides/events/'},{source:'docs/examples.md',route:'examples/'}],
  assets: [{source:'docs/reference/cli-spec.json',route:'reference/cli-spec.json'}], sourceAliases: {'examples/README.md':'docs/examples.md'}, routeAliases: {} };
const link = createLinkResolver(receipt);
test('all mapped pages, aliases and assets retain queries and fragments', () => {
  assert.equal(link('?mode=read#handler','API.md'),'/latest/api/?mode=read#handler');
  assert.equal(link('../API.md?mode=read#ctxfetch','docs/README.md'),'/latest/api/?mode=read#ctxfetch');
  assert.equal(link('./guides/events.md#event-context','docs/README.md'),'/latest/guides/events/#event-context');
  assert.equal(link('./reference/cli-spec.json?raw=1','docs/README.md'),'/latest/reference/cli-spec.json?raw=1');
  assert.equal(link('../../examples/README.md#catalog','docs/guides/project.md'),'/latest/examples/#catalog');
});
test('non-hosted files resolve to the exact source, archives retain their identity', () => {
  for (const file of ['packages/pulse/README.md','docs/internal/notes.md','docs/architecture/decisions/old.md','docs/nested/internal/file.md','docs/AGENTS.md']) {
    assert.equal(link('../'+file,'docs/README.md'),`https://github.com/pulse-compute/pulse/blob/${receipt.commit}/${file}`);
  }
  for (const value of ['#handler','https://example.com/a?b#c','mailto:hello@example.com','https://pulsecompute.io/v1.0.0-beta.7/api/#handler']) assert.equal(link(value,'API.md'),value);
});
test('preview references stay in preview and cannot escape the source root', () => {
  const preview = createLinkResolver({...receipt,prefix:'preview'});
  assert.equal(preview('https://pulsecompute.io/latest/api/?x=1#ctxfetch','docs/README.md'),'/preview/api/?x=1#ctxfetch');
  assert.equal(preview('/latest/api/#ctxfetch','docs/README.md'),'/preview/api/#ctxfetch');
  assert.throws(()=>link('../../secret','docs/README.md'),/escapes/);
  assert.throws(()=>link('%2e%2e/%2e%2e/secret','docs/README.md'),/escapes/);
  assert.throws(()=>link('javascript:alert(1)','docs/README.md'),/rejected/);
});
