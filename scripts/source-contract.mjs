import path from 'node:path';
export const beta7Commit = 'be650c7a98ce7f0602c737d9ea6c08e2a8fcc0eb';
// WEB-00 source policy, bounded to one immutable release. No renderer/sidebar.
export const beta7Contract = {
  schemaVersion: 'pulse.documentation-sources.v1',
  rootRoutes: { 'docs/README.md': '', 'README.md': 'project/', 'API.md': 'api/', 'CHANGELOG.md': 'changelog/' },
  documentationRoot: 'docs/', examplesRoot: 'examples/',
  excludedSegments: ['..', 'internal'], excludedPrefixes: ['docs/architecture/decisions/'], excludedNames: ['AGENTS.md'],
  sourceAliases: { 'examples/README.md': 'docs/examples.md' },
  routeAliases: { 'alpha-scope/': 'preview-scope/' }, hiddenPrefixes: ['docs/maintainers/'],
  assetPolicy: 'eligible-documentation-non-markdown',
};
export const beta9Commit = 'fda16de1b3520c65cc62574878727e753ade850c';
// Audited against the released canonical source/renderer inventory retained in
// tests/fixtures/beta9-baseline.json. Never applies to another or preview SHA.
export const beta9Contract = {
  ...beta7Contract,
  routeAliases: { ...beta7Contract.routeAliases, 'maintainers/compiler-efficiency-p01/': 'maintainers/testing/' },
};
export function legacyContract(commit, preview = false) {
  if (!preview && commit === beta7Commit) return { kind: 'beta7-adapter', contract: beta7Contract };
  if (!preview && commit === beta9Commit) return { kind: 'beta9-adapter', contract: beta9Contract };
  throw new Error('Source contract missing; legacy adapters support only the captured beta.7 and beta.9 commits');
}
export function safePath(value, { route = false } = {}) {
  if (typeof value !== 'string' || (!route && !value) || !/^[\p{L}\p{N}_.\/-]*$/u.test(value)
      || value.startsWith('/') || (route && value && !value.endsWith('/'))
      || value.replace(/\/$/, '').split('/').some((part) => part === '.' || part === '..' || (!part && value !== ''))) {
    throw new Error(`Unsafe ${route ? 'route' : 'source path'}: ${JSON.stringify(value)}`);
  }
  return value;
}
export function validateContract(data) {
  if (!data || data.schemaVersion !== 'pulse.documentation-sources.v1'
      || data.documentationRoot !== 'docs/' || data.examplesRoot !== 'examples/'
      || data.assetPolicy !== 'eligible-documentation-non-markdown') throw new Error('Unsupported source contract');
  if (JSON.stringify(Object.keys(data).sort()) !== JSON.stringify(Object.keys(beta7Contract).sort())) throw new Error('Unknown or missing source contract fields');
  for (const field of ['excludedSegments', 'excludedNames', 'excludedPrefixes', 'hiddenPrefixes']) {
    if (!Array.isArray(data[field]) || data[field].some((v) => typeof v !== 'string')) throw new Error(`Invalid ${field}`);
  }
  if (!data.excludedSegments.includes('internal') || !data.excludedNames.includes('AGENTS.md')
      || !data.excludedPrefixes.includes('docs/architecture/decisions/')) throw new Error('Missing publication exclusions');
  for (const field of ['excludedPrefixes', 'hiddenPrefixes']) data[field].forEach((v) => safePath(v, { route: true }));
  for (const field of ['rootRoutes', 'sourceAliases', 'routeAliases']) {
    if (!data[field] || Array.isArray(data[field]) || typeof data[field] !== 'object') throw new Error(`Invalid ${field}`);
    for (const [from, to] of Object.entries(data[field])) {
      safePath(from, { route: field === 'routeAliases' }); safePath(to, { route: field !== 'sourceAliases' });
    }
  }
  if (JSON.stringify(Object.keys(data.rootRoutes).sort()) !== JSON.stringify(Object.keys(beta7Contract.rootRoutes).sort())) throw new Error('Unsupported root sources');
  return data;
}
export function eligibleDoc(source, contract) {
  return source.startsWith(contract.documentationRoot)
    && !contract.excludedSegments.some((v) => source.split('/').includes(v))
    && !contract.excludedNames.includes(path.posix.basename(source))
    && !contract.excludedPrefixes.some((v) => source.startsWith(v));
}
export function sourceRoute(source, contract) {
  if (Object.hasOwn(contract.rootRoutes, source)) return contract.rootRoutes[source];
  if (source.startsWith(contract.examplesRoot) && source.endsWith('/README.md')) return source.slice(0, -9);
  const relative = source.slice(contract.documentationRoot.length);
  return relative.endsWith('/README.md') ? relative.slice(0, -9) : relative.slice(0, -3) + '/';
}
