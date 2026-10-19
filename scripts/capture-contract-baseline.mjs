#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import { readImport, sha256 } from './source-import.mjs';
import remarkPulse from './remark-pulse.mjs';
import { parseHtml, findAll, attribute } from '../tests/html.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
// Reads selected immutable Git blobs; never imports or executes code from Pulse.
// Anchors describe the website's Markdown interpretation, not legacy-renderer parity.
export async function captureContractBaseline(options) {
  const imported = readImport(options);
  const { receipt, manifest } = imported;
  assert.equal(receipt.contract.kind, 'native', 'Native source contract required; use pinned historical capture for legacy sources');
  const renderer = await createMarkdownProcessor({ smartypants: false, syntaxHighlight: false,
    remarkPlugins: [[remarkPulse, { receipt, includeRetirements: false, referenceLayout: false }]] });
  const pages = [];
  for (const page of imported.pages) {
    const rendered = await renderer.render(page.markdown, { frontmatter: { pulseSource: page.source } });
    const anchors = findAll(parseHtml(rendered.code), node => attribute(node, 'id') !== undefined).map(node => attribute(node, 'id'));
    assert.equal(new Set(anchors).size, anchors.length, `Duplicate content anchors: ${page.source}`);
    const { source, route, blob, sha256, hiddenInNavigation, hiddenInSearch } = page;
    pages.push({ source, route, blob, sha256, hiddenInNavigation, hiddenInSearch, anchors });
  }
  pages.sort((a,b) => a.route.localeCompare(b.route, 'en'));
  return {
    schemaVersion: 'pulse.website-source-baseline.v2', repository: receipt.repository,
    sourceCommit: receipt.commit, sourceTree: receipt.tree, mode: receipt.mode, tag: receipt.tag,
    releaseVersion: receipt.releaseVersion, documentation: manifest.documentation,
    evidence: 'immutable source contract and website Markdown interpretation; no legacy-renderer parity or archive/storage verification',
    contract: receipt.contract, manifest: receipt.manifest,
    websiteInputs: Object.fromEntries(['package-lock.json', 'scripts/source-import.mjs', 'scripts/source-contract.mjs',
      'scripts/remark-pulse.mjs', 'scripts/reference-presentation.mjs', 'scripts/source-links.mjs', 'scripts/capture-contract-baseline.mjs']
      .map(file => [file, sha256(readFileSync(resolve(root, file)))])),
    counts: { pages: pages.length, anchors: pages.reduce((n,p) => n + p.anchors.length, 0),
      sourceAssets: receipt.assets.length, aliases: Object.keys(receipt.routeAliases).length },
    pages, sourceAssets: receipt.assets.map(({ source, route, blob, sha256 }) => ({ source, route, blob, sha256 })),
    sourceAliases: receipt.sourceAliases,
    routeAliases: Object.entries(receipt.routeAliases).map(([route,target]) => ({route,target})).sort((a,b) => a.route.localeCompare(b.route, 'en')),
  };
}
export function writeBaseline(file, baseline, check = false) {
  const content = JSON.stringify(baseline, null, 2) + '\n';
  if (check) assert.equal(readFileSync(file, 'utf8'), content, 'Baseline differs from selected source or website inputs');
  else { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, content, { flag: 'wx' }); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { source: { type: 'string' }, lock: { type: 'string' },
    'preview-commit': { type: 'string' }, out: { type: 'string' }, check: { type: 'boolean', default: false } } });
  assert(values.source && values.out, 'Use --source <checkout> --out <new.json> [--lock <lock.json>] [--preview-commit <full-sha>] [--check]');
  const lockBytes = readFileSync(resolve(values.lock || resolve(root, 'source-lock.json')));
  const baseline = await captureContractBaseline({ source: resolve(values.source), lock: JSON.parse(lockBytes), lockBytes,
    previewCommit: values['preview-commit'] });
  writeBaseline(resolve(values.out), baseline, values.check);
  console.log(JSON.stringify({ status: 'passed', commit: baseline.sourceCommit, mode: baseline.mode, ...baseline.counts }));
}
