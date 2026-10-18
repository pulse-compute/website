import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageDeliveryOutput } from '../scripts/stage-delivery-output.mjs';
const names = ['delivery-report.json', 'response-policy.json', 'response-policy-provenance.json'];
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'delivery-output-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = join(root, '.pulse-site-preview'), output = join(root, 'website-delivery-output'); mkdirSync(source);
  for (const name of names) writeFileSync(join(source, name), `{ "file": "${name}" }\n`);
  return { root, source, output, succeeded: true };
}
test('exports exactly three intended files byte-for-byte from hidden source, excluding workspace material', t => {
  const f = fixture(t); writeFileSync(join(f.source, '.secret'), 'do not export'); writeFileSync(join(f.source, 'artifact-binding.json'), '{}');
  mkdirSync(join(f.source, 'durable')); writeFileSync(join(f.source, 'durable', 'payload'), 'do not export');
  assert.deepEqual(stageDeliveryOutput(f), names);
  assert.deepEqual(readdirSync(f.output).sort(), [...names].sort());
  for (const name of names) assert.deepEqual(readFileSync(join(f.output, name)), readFileSync(join(f.source, name)));
});
test('successful delivery with missing expected evidence fails, retaining available diagnostics for upload', t => {
  for (const name of names) {
    const f = fixture(t); rmSync(join(f.source, name));
    let staged = false;
    assert.throws(() => stageDeliveryOutput({ ...f, onStaged: value => { staged = value; } }), /Missing expected delivery output/);
    assert.equal(staged, true, 'Partial diagnostics remain eligible for upload');
    assert.deepEqual(readdirSync(f.output).sort(), names.filter(n => n !== name).sort());
  }
});
test('failed delivery retains partial policy evidence; legacy rollback requires only its report', t => {
  const f = fixture(t); rmSync(join(f.source, names[0]));
  assert.deepEqual(stageDeliveryOutput({ ...f, succeeded: false }), names.slice(1));
  const legacy = fixture(t); assert.deepEqual(stageDeliveryOutput({ ...legacy, legacy: true }), [names[0]]);
  assert.deepEqual(readdirSync(legacy.output), [names[0]]);
});
test('staging rejects symlink outputs and preexisting destination content', t => {
  const f = fixture(t); rmSync(join(f.source, names[0])); symlinkSync(join(f.source, names[1]), join(f.source, names[0]));
  assert.throws(() => stageDeliveryOutput(f), /regular file/);
  const other = fixture(t); mkdirSync(other.output); writeFileSync(join(other.output, 'unrelated'), 'not exportable');
  assert.throws(() => stageDeliveryOutput(other), /must be fresh/);
});
test('workflow stages both successful delivery modes and uploads only nonhidden allowlisted output', () => {
  const workflow = readFileSync(new URL('../.github/workflows/website-deploy.yml', import.meta.url), 'utf8');
  const stage = workflow.slice(workflow.indexOf('      - id: stage_outputs'));
  assert.match(stage, /if: always\(\)[\s\S]*run: node scripts\/stage-delivery-output.mjs/);
  assert.match(stage, /steps\.deliver\.outcome == 'success' \|\| steps\.restore\.outcome == 'success'/);
  assert.match(stage, /LEGACY_DELIVERY: \$\{\{ inputs\.legacy_snapshot_digest != '' \}\}/);
  assert.match(stage, /name: website-delivery-.*\n\s+path: website-delivery-output\/\n\s+include-hidden-files: false\n\s+if-no-files-found: error/);
  assert.match(stage, /if: always\(\) && steps\.stage_outputs\.outputs\.staged == 'true'/);
  assert.doesNotMatch(stage, /path: \.pulse-site-preview|include-hidden-files: true/);
});


test('workflow CLI marks only staged diagnostics for upload and fails missing successful output', t => {
  for (const complete of [true, false]) {
    const f = fixture(t), githubOutput = join(f.root, 'github-output');
    if (!complete) rmSync(join(f.source, 'response-policy-provenance.json'));
    const result = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/stage-delivery-output.mjs', import.meta.url))], {
      cwd: f.root, encoding: 'utf8', env: { ...process.env, DELIVERY_SUCCEEDED: 'true', LEGACY_DELIVERY: 'false', GITHUB_OUTPUT: githubOutput },
    });
    assert.equal(result.status, complete ? 0 : 1);
    assert.equal(readFileSync(githubOutput, 'utf8'), 'staged=true\n');
    assert.equal(readdirSync(f.output).length, complete ? 3 : 2);
    if (!complete) assert.match(result.stderr, /Missing expected delivery output: response-policy-provenance.json/);
  }
});
