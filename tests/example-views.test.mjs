import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { examplePresentation } from '../scripts/example-presentation.mjs';
import { hash, reportExamples, validateReportBundle, reportPayload } from '../scripts/example-reports.mjs';
const marker = '<!-- pulse-example-template:v1 -->';
const source = 'examples/sample/README.md';
const binding = { project: 'examples/sample', prepare: ['build', '--out', '.pulse-docs-build', '--json'], args: ['report', '--artifact', '.pulse-docs-build/pulse-build.json', '--json'] };
const markdown = marker + '\n<!-- pulse-doc-run ' + JSON.stringify(binding) + ' -->';
const page = { source, markdown };
const heading = value => ({ type: 'heading', depth: 2, children: [{ type: 'text', value }], data: { hProperties: { id: value.toLowerCase() } } });
test('example presentation preserves source nodes, commands and anchors; MCP has exactly three views', () => {
  for (const report of [true, false]) {
    const nodes = ['Code','Inspect','Doctor', ...(report ? ['Report'] : []), 'Workflow'].flatMap(value => [heading(value), { type: 'code', value: 'npm run ' + value.toLowerCase() }]);
    const tree = { children: [...nodes] };
    examplePresentation(tree, source, marker, { commit: 'a'.repeat(40), provenancePath: '/_astro/provenance.json', reports: report ? [{ source, project: 'examples/sample', path: '/demos/example-123456789abc.html' }] : [] });
    assert.deepEqual(tree.children.filter(n => n.type !== 'html'), nodes);
    const html = tree.children.filter(n => n.type === 'html').map(n => n.value).join('');
    assert.equal((html.match(/data-example-panel=/g) || []).length, report ? 4 : 3);
    assert.match(html, /data-example-tabs hidden/);
    assert.doesNotMatch(html, /<section[^>]* hidden/);
    assert.equal(html.includes('data-report-frame'), report);
    assert.doesNotMatch(html, /iframe[^>]* src=/);
  }
  const tree = { children: [heading('Code')] }, before = structuredClone(tree);
  examplePresentation(tree, source, 'legacy example'); assert.deepEqual(tree, before);
});
test('report bindings allow only the documented passive-report recipe', () => {
  assert.equal(reportExamples([page]).length, 1);
  assert.throws(() => reportExamples([{ ...page, markdown: markdown.replace('"build"', '"deploy"') }]), /Unsupported/);
});
test('bundle consumer fails closed for wrong source, missing examples, changed bytes and symlinks', () => {
  const directory = mkdtempSync(join(tmpdir(), 'example-bundle-test-'));
  try {
    const capsule = JSON.stringify({ kind: 'pulse.application-report', reportVersion: 1 });
    const html = `<script type="application/json" id="pulse-report-data">${capsule}</script>`;
    const example = reportExamples([page])[0];
    const entry = { ...example, htmlFile: 'sample.html', capsuleFile: 'sample.json', htmlSha256: hash(html), capsuleSha256: hash(capsule), payloadSha256: hash(reportPayload(html)) };
    const manifest = { schemaVersion: 'pulse.website-example-reports.v1', commit: 'a'.repeat(40), tree: 'b'.repeat(40), manifestSha256: 'c'.repeat(64), reports: [entry] };
    const imported = { pages: [page], receipt: { ...manifest, manifest: { sha256: manifest.manifestSha256 } } };
    const save = value => writeFileSync(join(directory, 'manifest.json'), JSON.stringify(value));
    writeFileSync(join(directory, 'sample.html'), html); writeFileSync(join(directory, 'sample.json'), capsule); save(manifest);
    assert.equal(validateReportBundle(directory, imported).reports.length, 1);
    assert.throws(() => validateReportBundle(null, imported), /required/);
    save({ ...manifest, commit: 'd'.repeat(40) }); assert.throws(() => validateReportBundle(directory, imported), /identity/);
    save({ ...manifest, reports: [] }); assert.throws(() => validateReportBundle(directory, imported), /set mismatch/);
    save(manifest); writeFileSync(join(directory, 'sample.html'), html + 'changed'); assert.throws(() => validateReportBundle(directory, imported), /digest/);
    rmSync(join(directory, 'sample.html')); symlinkSync(join(directory, 'sample.json'), join(directory, 'sample.html')); assert.throws(() => validateReportBundle(directory, imported), /Invalid bundle/);
    assert.deepEqual(validateReportBundle(null, { pages: [{ source, markdown: 'old source' }] }), { reports: [] });
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
