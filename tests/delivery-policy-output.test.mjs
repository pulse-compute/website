import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { artifactFixture } from './support/artifact.mjs';
import { hash, json, verifyArtifact } from '../scripts/artifact.mjs';
import { writeDeliveryPolicy } from '../scripts/delivery-policy-output.mjs';

test('policy export preserves retained bytes and binds hashes to both phases and verify-only', t => {
  const f = artifactFixture(t);
  const bytes = Buffer.from('{ "contentSecurityPolicy": "script-src \'self\' \'sha256-YQ==\'; style-src \'sha256-Yg==\'",\n "demoContentSecurityPolicy": "script-src \'sha256-YQ==\'; style-src \'sha256-Yg==\'; frame-ancestors \'self\'" }\n');
  writeFileSync(join(f.artifact, 'response-policy.json'), bytes);
  const manifest = f.candidate.manifest;
  manifest.evidence.find(e => e.path === 'response-policy.json').sha256 = hash(bytes);
  writeFileSync(join(f.artifact, 'artifact.json'), json(manifest));
  const candidate = verifyArtifact(f.artifact);
  const binding = { candidateDigest: candidate.digest, commit: manifest.website.commit, runId: 42, attempt: 1, artifactId: 123, archiveDigest: 'sha256:' + 'c'.repeat(64) };
  for (const phase of ['landing', 'docs']) for (const verifyOnly of [false, true]) {
    const output = join(f.root, `${phase}-${verifyOnly}`), summaryPath = join(f.root, 'summary.md');
    const result = writeDeliveryPolicy(candidate, { phase, verifyOnly, binding, reportPath: join(output, 'delivery-report.json'), summaryPath });
    assert.deepEqual(readFileSync(join(output, 'response-policy.json')), bytes, 'preserve formatting as well as values');
    assert.deepEqual(JSON.parse(readFileSync(join(output, 'response-policy-provenance.json'))), result);
    assert.equal(result.policySha256, hash(bytes)); assert.equal(result.artifactSha256, candidate.digest);
    assert.equal(result.websiteCommit, manifest.website.commit); assert.equal(result.sourceCommit, manifest.source.commit);
    assert.deepEqual(result.build, manifest.build); assert.equal(result.retainedArtifact.id, 123);
    assert.equal(result.phase, phase); assert.equal(result.verifyOnly, verifyOnly);
    assert.deepEqual(result.hashes.root['script-src'], ["'sha256-YQ=='"]);
    assert.deepEqual(result.hashes.demo['style-src'], ["'sha256-Yg=='"]);
    assert.equal(result.scope, 'selected-artifact-only'); assert.equal(result.cdnApplication, 'not-established-by-this-export');
    assert.equal(existsSync(join(output, 'delivery-report.json')), false, 'export cannot manufacture delivery success');
    assert.match(readFileSync(summaryPath, 'utf8'), /does not establish CDN application or a union/);
  }
});

test('wrong selected identity or changed policy fails before exporting evidence', t => {
  const f = artifactFixture(t), reportPath = join(f.root, 'out', 'delivery-report.json');
  const binding = { candidateDigest: f.candidate.digest, commit: f.candidate.manifest.website.commit, runId: 42, attempt: 1 };
  for (const wrong of [{ commit: 'c'.repeat(40) }, { candidateDigest: 'd'.repeat(64) }, { runId: 43 }, { attempt: 2 }]) {
    assert.throws(() => writeDeliveryPolicy(f.candidate, { phase: 'landing', verifyOnly: false, reportPath, binding: { ...binding, ...wrong } }), /binding mismatch/);
  }
  writeFileSync(join(f.artifact, 'response-policy.json'), '{}');
  assert.throws(() => writeDeliveryPolicy(f.candidate, { phase: 'docs', verifyOnly: true, reportPath }), /evidence mismatch/);
  assert.equal(existsSync(join(f.root, 'out')), false);
});

test('delivery exports only after authentication and upload uses the dedicated staging directory', () => {
  const command = readFileSync(new URL('../scripts/deliver.mjs', import.meta.url), 'utf8');
  assert.ok(command.indexOf('await verifyBinding(') < command.indexOf('writeDeliveryPolicy(candidate'));
  assert.ok(command.indexOf('retainedApproval(') < command.indexOf('writeDeliveryPolicy(candidate'));
  assert.match(command, /if \(options\['--report'\] && !options\['--legacy-snapshot'\]\) writeDeliveryPolicy/);
  const workflow = readFileSync(new URL('../.github/workflows/website-deploy.yml', import.meta.url), 'utf8');
  assert.match(workflow, /name: website-delivery-.*\n\s+path: website-delivery-output\//);
});
