// Website editorial ordering. Product source eligibility remains import-owned.
// Editorial menu omissions only. Import eligibility, routes and search stay intact.
const omittedFromSidebar = new Set(['docs/preview-scope.md', 'docs/architecture/vision.md', 'docs/architecture/current-contracts.md',
  'docs/guides/grip.md', 'docs/guides/fastly-capabilities.md', 'docs/guides/compatibility-imports.md']);
export const isSidebarPage = page => !page.hiddenInNavigation && !omittedFromSidebar.has(page.source);
const sections = [
  { label: 'Start', sources: ['docs/README.md', 'docs/getting-started.md', 'docs/preview-scope.md', 'README.md', 'CHANGELOG.md'] },
  { label: 'Guides', prefixes: ['docs/guides/'], first: [
    'docs/guides/routing.md', 'docs/guides/json-schemas.md',
    'docs/guides/fetching-and-composition.md', 'docs/guides/project-lifecycle.md',
    'docs/guides/events.md', 'docs/guides/migrating-from-express.md',
    'docs/guides/deploying-node.md', 'docs/guides/deploying-fastly.md',
    'docs/guides/troubleshooting.md',
  ] },
  { label: 'Examples', sources: ['docs/examples.md'], prefixes: ['examples/'] },
  { label: 'Reference', sources: ['API.md'], prefixes: ['docs/reference/'], first: [
    'docs/reference/README.md', 'API.md', 'docs/reference/cli.md',
    'docs/reference/native-build-optimization.md',
  ] },
  { label: 'Packages', prefixes: ['docs/packages/'], first: ['docs/packages/README.md', 'docs/packages/pulse.md', 'docs/packages/cli.md', 'docs/packages/runtime.md'], last: ['docs/packages/implementation-packages.md'] },
  { label: 'Concepts', prefixes: ['docs/concepts/', 'docs/architecture/'], first: ['docs/architecture/overview.md',
    'docs/concepts/targets-and-hosts.md', 'docs/concepts/contracts-and-providers.md',
    'docs/concepts/effects-and-continuations.md', 'docs/concepts/bodies.md',
    'docs/concepts/compilation-and-lowering.md', 'docs/concepts/entities-and-adapters.md',
    'docs/concepts/package-owned-lowering.md'] },
  { label: 'Authors and contributors', prefixes: ['docs/contributing/'], first: ['docs/contributing/README.md'] },
];
const labels = {
  'docs/README.md': 'Overview', 'docs/getting-started.md': 'Get started',
  'README.md': 'Repository README', 'CHANGELOG.md': 'Changelog', 'API.md': 'API reference',
  'docs/examples.md': 'Example overview', 'docs/reference/README.md': 'Reference overview',
  'docs/reference/cli.md': 'CLI reference', 'docs/packages/README.md': 'Package overview',
  'docs/contributing/README.md': 'Contributor overview',
};
// Contextual navigation is presentation only: keep selected-source content,
// searchable pages and historical exact-version routes intact.
export function relatedGuides(receipt, source) {
  if (source !== 'docs/guides/deploying-fastly.md') return [];
  return [
    ['docs/guides/fastly-capabilities.md', 'Config, secrets and KV'],
    ['docs/guides/grip.md', 'GRIP and Fanout'],
  ].flatMap(([target, label]) => {
    const page = receipt.pages.find(page => page.source === target);
    return page ? [{ label, link: `/${receipt.prefix}/${page.route}` }] : [];
  });
}
export function docsNavigation(receipt) {
  const remaining = new Set(receipt.pages.filter(isSidebarPage));
  const sidebar = sections.map((section) => {
    const pages = [...remaining].filter((page) => section.sources?.includes(page.source) || section.prefixes?.some((prefix) => page.source.startsWith(prefix)));
    const first = section.first || section.sources || [];
    const last = section.last || [];
    const rank = (page) => first.includes(page.source) ? first.indexOf(page.source)
      : last.includes(page.source) ? first.length + 1 + last.indexOf(page.source) : first.length;
    pages.sort((a, b) => rank(a) - rank(b) || a.source.localeCompare(b.source, 'en'));
    pages.forEach((page) => remaining.delete(page));
    return { label: section.label, collapsed: section.label !== 'Start',
      items: pages.map((page) => ({ label: labels[page.source] || page.title, link: `/${receipt.prefix}/${page.route}` })) };
  }).filter((section) => section.items.length);
  if (remaining.size) throw new Error(`Unclassified public documentation: ${[...remaining].map((page) => page.source).join(', ')}`);
  return sidebar;
}
