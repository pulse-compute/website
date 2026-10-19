import assert from 'node:assert/strict';
import { docsNavigation } from '../scripts/docs-navigation.mjs';
export function assertMenuContract(receipt) {
  const before = structuredClone(receipt);
  const menu = docsNavigation(receipt);
  assert.deepEqual(menu.map(s => s.label), ['Start', 'Guides', 'Examples', 'Reference', 'Packages', 'Concepts', 'Authors and contributors']);
  assert.deepEqual(menu.map(s => s.collapsed), [false, true, true, true, true, true, true]);
  const routes = label => menu.find(s => s.label === label).items.map(i => i.link.slice(receipt.prefix.length + 2));
  assert.deepEqual(routes('Guides'), ['routing', 'json-schemas', 'fetching-and-composition', 'project-lifecycle', 'events', 'migrating-from-express', 'deploying-node', 'deploying-fastly', 'troubleshooting'].map(p => `guides/${p}/`));
  assert.deepEqual(routes('Packages'), ['', 'pulse', 'cli', 'runtime', 'assets', 'crypto', 'entities', 'grip', 'jwt', 'mcp', 'provider-fastly', 's3', 'implementation-packages'].map(p => `packages/${p ? p + '/' : ''}`));
  assert.deepEqual(routes('Concepts'), ['architecture/overview/', 'concepts/targets-and-hosts/', 'concepts/contracts-and-providers/', 'concepts/effects-and-continuations/', 'concepts/bodies/', 'concepts/compilation-and-lowering/', 'concepts/entities-and-adapters/', 'concepts/package-owned-lowering/']);
  const items = menu.flatMap(s => s.items);
  for (const [route, label] of [['project/', 'Repository README'], ['api/', 'API reference']]) {
    assert.equal(items.find(i => i.link === `/${receipt.prefix}/${route}`).label, label);
  }
  for (const route of ['preview-scope/', 'architecture/vision/', 'architecture/current-contracts/', 'guides/grip/', 'guides/fastly-capabilities/', 'guides/compatibility-imports/']) assert.ok(!items.some(i => i.link === `/${receipt.prefix}/${route}`));
  assert.deepEqual(receipt, before, 'menu policy must not mutate source metadata');
}
