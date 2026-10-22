import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, lstatSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { externalizeHtml, writeAssets } from './external-assets.mjs';
export const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export function reportExamples(pages) {
  return pages.filter(p => p.source.startsWith('examples/') && p.markdown.includes('<!-- pulse-example-template:v1 -->')).map(page => {
    const bindings = [...page.markdown.matchAll(/<!-- pulse-doc-run (.*?) -->/g)].map(m => JSON.parse(m[1]));
    const report = bindings.find(b => b.args[0] === 'report');
    if (report) {
      const exampleRoot = page.source.replace(/\/README.md$/, '');
      // A canonical page may document its contained compiled application.
      // Reject traversal, siblings and alternate path spellings before capture.
      const project = report.project;
      const child = typeof project === 'string' && project.startsWith(exampleRoot + '/')
        ? project.slice(exampleRoot.length + 1) : '';
      const contained = project === exampleRoot || /^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(child);
      const profile = report.prepare?.[1] === '--profile' ? report.prepare[2] : null;
      const expected = ['build', ...(profile ? ['--profile', profile] : []), '--out', '.pulse-docs-build', '--json'];
      if (!contained || JSON.stringify(report.prepare) !== JSON.stringify(expected)
          || JSON.stringify(report.args) !== JSON.stringify(['report', '--artifact', '.pulse-docs-build/pulse-build.json', '--json'])
          || (profile && !/^[a-z0-9-]+$/.test(profile))) throw new Error(`Unsupported report binding: ${page.source}`);
      return { source: page.source, sourceSha256: hash(page.markdown), project, profile, prepare: expected };
    }
    return null;
  }).filter(Boolean);
}
export function reportPayload(html) {
  const matches = [...html.matchAll(/<script\b[^>]*\bid="pulse-report-data"[^>]*>([\s\S]*?)<\/script>/g)];
  if (matches.length !== 1) throw new Error('Expected exactly one report payload');
  JSON.parse(matches[0][1]);
  return matches[0][1];
}
function readRegular(root, name) {
  if (!/^[a-z0-9-]+\.(?:json|html)$/.test(name)) throw new Error('Unsafe bundle path');
  const file = join(root, name), stat = lstatSync(file);
  if (!stat.isFile() || stat.size > 64 * 1024 * 1024) throw new Error('Invalid bundle file');
  return readFileSync(file);
}
// This is an integrity check of reviewed trusted producer output, not HTML
// authentication. Never accept arbitrary user-uploaded report bundles.
export function validateReportBundle(directory, imported) {
  const expected = reportExamples(imported.pages);
  if (!expected.length) return { reports: [] };
  if (!directory) throw new Error('Example reports required: run the explicit trusted capture and set PULSE_EXAMPLE_REPORTS');
  if (!lstatSync(directory).isDirectory()) throw new Error('Invalid bundle directory');
  const manifest = JSON.parse(readRegular(directory, 'manifest.json'));
  if (manifest.schemaVersion !== 'pulse.website-example-reports.v1' || manifest.commit !== imported.receipt.commit
      || manifest.tree !== imported.receipt.tree || manifest.manifestSha256 !== imported.receipt.manifest.sha256) throw new Error('Report source identity mismatch');
  if (!Array.isArray(manifest.reports) || manifest.reports.length !== expected.length) throw new Error('Report set mismatch');
  const reports = expected.map(example => {
    const entries = manifest.reports.filter(r => r.source === example.source);
    if (entries.length !== 1) throw new Error('Report example mismatch');
    const entry = entries[0];
    for (const key of ['sourceSha256', 'project', 'profile']) if (entry[key] !== example[key]) throw new Error(`Report ${key} mismatch`);
    const html = readRegular(directory, entry.htmlFile).toString('utf8');
    const capsule = readRegular(directory, entry.capsuleFile);
    if (hash(html) !== entry.htmlSha256 || hash(capsule) !== entry.capsuleSha256 || hash(reportPayload(html)) !== entry.payloadSha256) throw new Error('Report digest mismatch');
    const model = JSON.parse(capsule);
    if (model.kind !== 'pulse.application-report' || model.reportVersion !== 1) throw new Error('Invalid report capsule');
    return { ...entry, html };
  });
  return { ...manifest, reports };
}
export function prepareExampleReports(root, directory, imported) {
  const bundle = validateReportBundle(directory, imported);
  // Dedicated generated directories; never remove hand-maintained demo fixtures.
  rmSync(join(root, 'public/demos/examples'), { recursive: true, force: true });
  rmSync(join(root, 'public/_astro/example-reports'), { recursive: true, force: true });
  const assets = new Map(), reports = [];
  for (const { html: original, ...entry } of bundle.reports) {
    const transformed = externalizeHtml(original, { demo: true });
    if (reportPayload(transformed.html) !== reportPayload(original)) throw new Error('Report payload changed');
    // Keep generated assets in their own cleanable immutable namespace.
    let html = transformed.html;
    for (const [path, bytes] of transformed.assets) {
      const scoped = path.replace('/_astro/', '/_astro/example-reports/');
      html = html.replaceAll(path, scoped); assets.set(scoped, bytes);
    }
    const viewerSha256 = hash(html);
    const path = `/demos/examples/${entry.project.slice(9).replaceAll('/', '-')}-${viewerSha256.slice(0, 12)}.html`;
    assets.set(path, html); reports.push({ ...entry, path, viewerSha256 });
  }
  const provenance = { ...bundle, reports };
  const bytes = JSON.stringify(provenance, null, 2) + '\n';
  const provenancePath = reports.length ? `/_astro/example-reports/provenance-${hash(bytes)}.json` : null;
  if (provenancePath) assets.set(provenancePath, bytes);
  writeAssets(join(root, 'public'), assets);
  mkdirSync(join(root, '.pulse-content'), { recursive: true });
  writeFileSync(join(root, '.pulse-content/example-reports.json'), JSON.stringify({ commit: imported.receipt.commit, provenancePath, reports }, null, 2) + '\n');
}
