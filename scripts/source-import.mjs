import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync, rmSync, renameSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { legacyContract, validateContract, safePath, eligibleDoc, sourceRoute } from './source-contract.mjs';
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const decode = (bytes) => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
const versionPattern = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?$/;
const validVersion = (value) => typeof value === 'string' && versionPattern.test(value)
  && (!value.includes('-') || value.slice(value.indexOf('-') + 1).split('.').every((part) => !/^\d+$/.test(part) || part === '0' || !part.startsWith('0')));
export function validateLock(lock) {
  if (!lock || JSON.stringify(Object.keys(lock).sort()) !== JSON.stringify(['schemaVersion', 'repository', 'commit', 'tag', 'releaseVersion'].sort())
      || lock.schemaVersion !== 'pulse.website-source.v1' || lock.repository !== 'pulse-compute/pulse'
      || !/^[a-f0-9]{40}$/.test(lock.commit) || !validVersion(lock.releaseVersion) || lock.tag !== `v${lock.releaseVersion}`) {
    throw new Error('Invalid source-lock.json: require full SHA, release version and matching tag');
  }
  return lock;
}
export function readImport({ source, lock, previewCommit, lockBytes = JSON.stringify(lock) }) {
  validateLock(lock);
  const git = (...args) => execFileSync('git', ['-C', source, ...args], { maxBuffer: 32 * 1024 * 1024 });
  const textGit = (...args) => decode(git(...args)).trim();
  const origin = textGit('remote', 'get-url', 'origin');
  if (!['https://github.com/pulse-compute/pulse.git', 'https://github.com/pulse-compute/pulse', 'git@github.com:pulse-compute/pulse.git', 'ssh://git@github.com/pulse-compute/pulse.git'].includes(origin)) throw new Error('Source origin must identify pulse-compute/pulse');
  const commit = previewCommit || lock.commit;
  if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error('Preview requires a full commit SHA');
  if (textGit('rev-parse', 'HEAD') !== commit) throw new Error('Checkout HEAD must match the selected full SHA');
  if (textGit('status', '--porcelain', '--untracked-files=no')) throw new Error('Tracked source inputs must be clean');
  let resolvedTag = null;
  if (!previewCommit) {
    resolvedTag = textGit('rev-parse', `${lock.tag}^{commit}`);
    if (resolvedTag !== commit) throw new Error('Published tag must resolve to locked commit');
  }
  const entries = new Map(decode(git('ls-tree', '-r', '-z', '--full-tree', commit)).split('\0').filter(Boolean).map((line) => {
    const match = /^(\d+) (\w+) ([a-f0-9]{40})\t(.+)$/.exec(line);
    if (!match) throw new Error('Invalid Git tree entry');
    return [match[4], { mode: match[1], type: match[2], blob: match[3] }];
  }));
  // Read immutable blobs, never working-tree files or imported executable code.
  const read = (file) => {
    safePath(file);
    const entry = entries.get(file);
    if (!entry || !['100644', '100755'].includes(entry.mode) || entry.type !== 'blob') throw new Error(`Missing regular source blob: ${file}`);
    return { ...entry, bytes: git('cat-file', 'blob', entry.blob) };
  };
  const manifestPath = 'release/pulse-release-manifest.json';
  const manifestInput = read(manifestPath);
  const manifest = JSON.parse(decode(manifestInput.bytes));
  if (manifest.schemaVersion !== 'pulse.release-catalog.v1' || manifest.repository?.type !== 'git'
      || manifest.repository?.url !== 'git+https://github.com/pulse-compute/pulse.git'
      || manifest.repository?.web !== 'https://github.com/pulse-compute/pulse'
      || manifest.documentation?.source !== 'docs/README.md' || !validVersion(manifest.releaseVersion) || (!previewCommit && manifest.releaseVersion !== lock.releaseVersion)
      || manifest.documentation?.origin !== 'https://pulsecompute.io' || manifest.documentation?.basePath !== '/'
      || manifest.documentation?.version !== `v${manifest.releaseVersion}` || manifest.documentation?.latestAlias !== 'latest') {
    throw new Error('Release manifest identity differs from source selection');
  }
  const contractPath = 'release/documentation-sources.json';
  let contract, contractReceipt;
  if (entries.has(contractPath)) {
    const input = read(contractPath);
    contract = validateContract(JSON.parse(decode(input.bytes)));
    contractReceipt = { kind: 'native', path: contractPath, blob: input.blob, sha256: sha256(input.bytes) };
  } else {
    const legacy = legacyContract(commit, !!previewCommit);
    contract = validateContract(legacy.contract);
    contractReceipt = { kind: legacy.kind, commit, sha256: sha256(JSON.stringify(contract)) };
  }
  const prefix = previewCommit ? 'preview' : 'latest';
  const pages = [], assets = [], outputs = new Set();
  const reserve = (route) => {
    if (outputs.has(route) || [...outputs].some((old) => old.startsWith(route + '/') || route.startsWith(old + '/'))) throw new Error(`Output collision: ${route}`);
    outputs.add(route);
  };
  for (const file of [...entries.keys()].sort()) {
    const doc = eligibleDoc(file, contract);
    const example = file.startsWith(contract.examplesRoot) && file.endsWith('/README.md')
      && !file.split('/').some((v) => ['internal', 'AGENTS.md'].includes(v));
    const page = (Object.hasOwn(contract.rootRoutes, file) || (doc && file.endsWith('.md')) || example)
      && !Object.hasOwn(contract.sourceAliases, file);
    if (!page && !(doc && !file.endsWith('.md'))) continue;
    const input = read(file);
    const common = { source: file, blob: input.blob, sha256: sha256(input.bytes), bytes: input.bytes };
    if (page) {
      const route = safePath(sourceRoute(file, contract), { route: true });
      reserve(`${route}index.html`);
      const markdown = decode(input.bytes);
      if (markdown.split('\n')[0].trim() === '---') throw new Error(`Product frontmatter is not supported: ${file}`);
      const title = /^#\s+(.+?)\s*#*\s*$/m.exec(markdown)?.[1]?.replace(/[`*_~]/g, '').trim();
      if (!title) throw new Error(`Missing page title: ${file}`);
      const hidden = contract.hiddenPrefixes.some((value) => file.startsWith(value));
      pages.push({ ...common, route, title, markdown, hiddenInNavigation: hidden, hiddenInSearch: hidden });
    } else {
      const route = safePath(file.slice(contract.documentationRoot.length));
      reserve(route); assets.push({ ...common, route, byteLength: input.bytes.length });
    }
  }
  for (const root of Object.keys(contract.rootRoutes)) if (!pages.some((page) => page.source === root)) throw new Error(`Required root page missing: ${root}`);
  for (const [from, to] of Object.entries(contract.sourceAliases)) {
    if (!entries.has(from) || !pages.some((page) => page.source === to)) throw new Error(`Invalid source alias: ${from}`);
    if (!(eligibleDoc(from, contract) || (from.startsWith('examples/') && from.endsWith('/README.md')))) throw new Error(`Ineligible source alias: ${from}`);
    read(from);
  }
  for (const [from, to] of Object.entries(contract.routeAliases)) {
    if (!pages.some((page) => page.route === to)) throw new Error(`Alias target is not a hosted page: ${to}`);
    reserve(`${from}index.html`);
  }
  const clean = ({ bytes, markdown, ...entry }) => entry;
  const receipt = {
    schemaVersion: 'pulse.website-import.v1', mode: previewCommit ? 'unreleased-preview' : 'published', prefix,
    repository: lock.repository, commit, tree: textGit('rev-parse', `${commit}^{tree}`), tag: previewCommit ? null : lock.tag, resolvedTag,
    lockSha256: sha256(lockBytes), releaseVersion: manifest.releaseVersion,
    manifest: { path: manifestPath, blob: manifestInput.blob, sha256: sha256(manifestInput.bytes) },
    contract: contractReceipt, pages: pages.map(clean), assets: assets.map(clean),
    sourceAliases: contract.sourceAliases, routeAliases: contract.routeAliases,
  };
  if (!previewCommit && entries.has('release/documentation-versions.json')) {
    const path = 'release/documentation-versions.json', input = read(path);
    const catalog = JSON.parse(decode(input.bytes));
    if (catalog.schemaVersion !== 'pulse.documentation-versions.v1' || !Array.isArray(catalog.versions)) throw new Error('Unsupported published version catalog');
    receipt.versionCatalog = { path, blob: input.blob, sha256: sha256(input.bytes), latest: catalog.latest,
      versions: catalog.versions.map(({ version, segment, channel, releasedAt, status }) => ({ version, segment, channel, releasedAt, status })) };
  }
  return { receipt, manifest, pages, assets };
}
export function writeImport(root, imported, probe) {
  // Validation finishes before disposable output is replaced. No archives touched.
  const stage = join(root, '.pulse-content', 'stage');
  rmSync(stage, { recursive: true, force: true });
  const put = (file, bytes) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, bytes); };
  const { receipt, pages, assets } = imported;
  for (const page of pages) {
    const header = [ '---', `title: ${JSON.stringify(page.title)}`, `pulseSource: ${JSON.stringify(page.source)}`,
      `editUrl: ${JSON.stringify(`https://github.com/${receipt.repository}/blob/${receipt.commit}/${page.source}`)}`,
      `sidebar: { hidden: ${page.hiddenInNavigation} }`, `pagefind: ${!page.hiddenInSearch}`,
      ...(page.hiddenInNavigation ? ['prev: false', 'next: false'] : []),
      ...(receipt.mode === 'unreleased-preview' ? ['banner: { content: "Unreleased source preview" }'] : []), '---', '' ].join('\n');
    put(join(stage, 'docs', receipt.prefix, page.route, 'index.md'), header + page.markdown);
  }
  if (probe) put(join(stage, 'docs/proof/markdown.md'), '---\ntitle: Markdown rendering probe\npagefind: false\nprev: false\nnext: false\n---\n\n' + probe);
  mkdirSync(join(stage, 'assets'), { recursive: true });
  for (const asset of assets) put(join(stage, 'assets', asset.route), asset.bytes);
  const docs = join(root, 'src/content/docs');
  rmSync(join(root, '.astro'), { recursive: true, force: true });
  rmSync(docs, { recursive: true, force: true });
  mkdirSync(dirname(docs), { recursive: true }); renameSync(join(stage, 'docs'), docs);
  for (const prefix of ['latest', 'preview']) rmSync(join(root, 'public', prefix), { recursive: true, force: true });
  mkdirSync(join(root, 'public'), { recursive: true }); renameSync(join(stage, 'assets'), join(root, 'public', receipt.prefix));
  put(join(root, '.pulse-content/import-manifest.json'), JSON.stringify(receipt, null, 2) + '\n');
  if (imported.landing) put(join(root, '.pulse-content/landing.json'), JSON.stringify(imported.landing, null, 2) + '\n');
  put(join(root, '.pulse-content/release.json'), JSON.stringify({ version: receipt.mode === 'published' ? receipt.releaseVersion : 'Unreleased preview',
    manifestVersion: receipt.releaseVersion, prefix: receipt.prefix, sourceCommit: receipt.commit, mode: receipt.mode }, null, 2) + '\n');
  rmSync(stage, { recursive: true, force: true });
}
export function fetchSource(root, lock) {
  validateLock(lock);
  const directory = join(root, '.pulse-source');
  if (existsSync(directory)) throw new Error('Source cache already exists; provide a clean separate checkout or remove the disposable cache explicitly');
  execFileSync('git', ['-c', 'core.hooksPath=/dev/null', 'clone', '--depth=1', '--branch', lock.tag, '--no-checkout',
    `https://github.com/${lock.repository}.git`, directory], { stdio: 'inherit' });
  const tag = execFileSync('git', ['-C', directory, 'rev-parse', `${lock.tag}^{commit}`], { encoding: 'utf8' }).trim();
  if (tag !== lock.commit) throw new Error('Fetched tag does not match source lock');
  execFileSync('git', ['-C', directory, '-c', 'core.hooksPath=/dev/null', 'checkout', '--detach', lock.commit], { stdio: 'inherit' });
}

// Both baseline kinds bind an exact source; v2 additionally binds native-contract
// identity and preview/released mode. Historical v1 evidence stays historical.
export function validateBaselineIdentity(receipt, baseline) {
  if (!['pulse.website-migration-baseline.v1', 'pulse.website-source-baseline.v2'].includes(baseline.schemaVersion)
      || baseline.repository !== receipt.repository || baseline.sourceCommit !== receipt.commit
      || baseline.sourceTree !== receipt.tree || baseline.releaseVersion !== receipt.releaseVersion) {
    throw new Error('Baseline source identity differs');
  }
  if (baseline.schemaVersion === 'pulse.website-source-baseline.v2') {
    if (baseline.mode !== receipt.mode || baseline.tag !== receipt.tag || receipt.contract.kind !== 'native'
        || baseline.contract?.sha256 !== receipt.contract.sha256 || baseline.manifest?.sha256 !== receipt.manifest.sha256) {
      throw new Error('Baseline mode or native contract differs');
    }
  } else if (receipt.mode !== 'published') throw new Error('Historical baseline requires its published source');
}
