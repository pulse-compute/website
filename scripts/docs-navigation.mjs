// Website editorial ordering. Product source eligibility remains import-owned.
// Editorial menu omissions only. Import eligibility, routes and search stay intact.
const omittedFromSidebar = new Set(['docs/preview-scope.md', 'docs/architecture/vision.md']);
export const isSidebarPage = page => !page.hiddenInNavigation && !omittedFromSidebar.has(page.source);
const sections = [
  { label: 'Start', sources: ['docs/README.md', 'docs/getting-started.md', 'docs/preview-scope.md', 'README.md', 'CHANGELOG.md'] },
  { label: 'Examples', sources: ['docs/examples.md'], prefixes: ['examples/'] },
  { label: 'Guides', prefixes: ['docs/guides/'], first: ['docs/guides/project-lifecycle.md', 'docs/guides/migrating-from-express.md'] },
  { label: 'Concepts', prefixes: ['docs/concepts/', 'docs/architecture/'], first: ['docs/architecture/overview.md', 'docs/architecture/current-contracts.md'] },
  { label: 'Packages', prefixes: ['docs/packages/'], first: ['docs/packages/README.md'] },
  { label: 'Reference', sources: ['API.md'], prefixes: ['docs/reference/'], first: ['docs/reference/README.md', 'API.md', 'docs/reference/cli.md'] },
  { label: 'Authors and contributors', prefixes: ['docs/contributing/'], first: ['docs/contributing/README.md'] },
];
const labels = {
  'docs/README.md': 'Overview', 'docs/getting-started.md': 'Get started',
  'README.md': 'Repository overview', 'CHANGELOG.md': 'Changelog', 'API.md': 'API',
  'docs/examples.md': 'Example overview', 'docs/reference/README.md': 'Reference overview',
  'docs/reference/cli.md': 'CLI reference', 'docs/packages/README.md': 'Package overview',
  'docs/contributing/README.md': 'Contributor overview',
};
export function docsNavigation(receipt) {
  const remaining = new Set(receipt.pages.filter(isSidebarPage));
  const sidebar = sections.map((section) => {
    const pages = [...remaining].filter((page) => section.sources?.includes(page.source) || section.prefixes?.some((prefix) => page.source.startsWith(prefix)));
    const first = section.first || section.sources || [];
    const rank = (page) => first.includes(page.source) ? first.indexOf(page.source) : first.length;
    pages.sort((a, b) => rank(a) - rank(b) || a.source.localeCompare(b.source, 'en'));
    pages.forEach((page) => remaining.delete(page));
    return { label: section.label, collapsed: !['Start', 'Examples'].includes(section.label),
      items: pages.map((page) => ({ label: labels[page.source] || page.title, link: `/${receipt.prefix}/${page.route}` })) };
  }).filter((section) => section.items.length);
  if (remaining.size) throw new Error(`Unclassified public documentation: ${[...remaining].map((page) => page.source).join(', ')}`);
  return sidebar;
}
