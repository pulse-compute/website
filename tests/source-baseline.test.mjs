import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { beta7Contract } from '../scripts/source-contract.mjs';
import { readImport, validateBaselineIdentity } from '../scripts/source-import.mjs';
import { captureContractBaseline, writeBaseline } from '../scripts/capture-contract-baseline.mjs';
function fixture(t) {
  const source = mkdtempSync(join(tmpdir(), 'pulse-baseline-'));
  t.after(() => rmSync(source, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', source, ...args], { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] }).trim();
  const put = (file, data) => { mkdirSync(dirname(join(source, file)), { recursive: true }); writeFileSync(join(source, file), data); };
  git('init','-q'); git('config','user.name','Baseline test'); git('config','user.email','test@example.invalid');
  git('remote','add','origin','https://github.com/pulse-compute/pulse.git');
  for (const file of [...Object.keys(beta7Contract.rootRoutes), 'docs/preview-scope.md', 'docs/examples.md', 'examples/README.md', 'docs/maintainers/testing.md']) {
    put(file, '# Title\n\n## Repeat\n\n## Repeat\n\n<a id="stable"></a>\n\n## Override\n\n<a name="standalone"></a>\n\n```html\n<h2 id="not-an-anchor">Code</h2>\n```\n');
  }
  put('docs/internal/private.md', '# Excluded');
  put('docs/reference/data.json', '{}');
  put('release/documentation-sources.json', JSON.stringify(beta7Contract));
  put('release/pulse-release-manifest.json', JSON.stringify({ schemaVersion:'pulse.release-catalog.v1', releaseVersion:'1.2.3',
    repository:{type:'git',url:'git+https://github.com/pulse-compute/pulse.git',web:'https://github.com/pulse-compute/pulse'},
    documentation:{source:'docs/README.md',origin:'https://pulsecompute.io',basePath:'/',version:'v1.2.3',latestAlias:'latest'} }));
  put('scripts/build-docs-site.cjs', "require('node:fs').writeFileSync('EXECUTED', 'bad'); throw Error('never execute');");
  git('add','.'); git('commit','-qm','Fixture'); const commit=git('rev-parse','HEAD'); git('tag','v1.2.3');
  return { source, git, put, lock:{schemaVersion:'pulse.website-source.v1',repository:'pulse-compute/pulse',commit,tag:'v1.2.3',releaseVersion:'1.2.3'} };
}
test('native baseline is deterministic, provenance-bound, source-only and never executes imported code', async t => {
  const f=fixture(t); const before=f.git('status','--porcelain');
  const a=await captureContractBaseline(f), b=await captureContractBaseline(f);
  assert.deepEqual(a,b); assert.equal(a.mode,'published'); assert.equal(a.tag,'v1.2.3');
  for (const page of a.pages) assert.deepEqual(page.anchors,['title','repeat','repeat-1','stable','standalone']);
  assert.ok(!a.pages.find(p=>p.source==='docs/maintainers/testing.md').anchors.includes('jwt-and-crypto-proof-seals'));
  assert.equal(a.sourceAssets.length,1); assert.ok(!('archives' in a));
  assert.ok(!a.pages.some(p=>p.source.includes('internal'))); assert.ok(!existsSync(join(f.source,'EXECUTED')));
  assert.equal(f.git('status','--porcelain'),before);
  const receipt=readImport(f).receipt; validateBaselineIdentity(receipt,a);
  for (const change of [x=>x.sourceCommit='0'.repeat(40),x=>x.sourceTree='0'.repeat(40),x=>x.mode='unreleased-preview',x=>x.contract.sha256='0'.repeat(64)]) {
    const bad=structuredClone(a); change(bad); assert.throws(()=>validateBaselineIdentity(receipt,bad));
  }
  const out=join(f.source,'baseline.json'); writeBaseline(out,a); writeBaseline(out,b,true);
  assert.throws(()=>writeBaseline(out,b),/EEXIST/); const saved=readFileSync(out,'utf8');
  assert.throws(()=>writeBaseline(out,{...b,sourceCommit:'0'.repeat(40)},true)); assert.equal(readFileSync(out,'utf8'),saved);
});
test('preview mode never claims a release and dirty/missing-contract inputs fail', async t => {
  const f=fixture(t); f.git('tag','-d','v1.2.3');
  const preview=await captureContractBaseline({...f,previewCommit:f.lock.commit});
  assert.equal(preview.mode,'unreleased-preview'); assert.equal(preview.tag,null);
  await assert.rejects(captureContractBaseline(f));
  f.put('README.md','# Dirty'); await assert.rejects(captureContractBaseline({...f,previewCommit:f.lock.commit}),/clean/);
  f.git('checkout','--','README.md'); f.git('rm','release/documentation-sources.json'); f.git('commit','-qm','No contract');
  await assert.rejects(captureContractBaseline({...f,previewCommit:f.git('rev-parse','HEAD')}),/legacy|support only/);
});

test('historical capture refuses a different commit before executing its renderer', t => {
  const f=fixture(t);
  assert.throws(() => execFileSync(process.execPath, ['scripts/capture-source-baseline.cjs', '--source', f.source,
    '--out', join(f.source,'legacy.json')], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }), /pinned to the historical beta.9/);
  assert.equal(existsSync(join(f.source,'legacy.json')),false);
});
