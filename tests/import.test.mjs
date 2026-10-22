import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readImport, writeImport, validateLock, sha256 } from '../scripts/source-import.mjs';
import { beta7Contract, validateContract, safePath } from '../scripts/source-contract.mjs';
function fixture(t, mutate = ()=>{}) {
  const root = mkdtempSync(join(tmpdir(),'pulse-import-')); t.after(()=>rmSync(root,{recursive:true,force:true}));
  const source=join(root,'source'); mkdirSync(source);
  const git=(...args)=>execFileSync('git',['-C',source,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  git('init','-q'); git('config','user.email','test@example.invalid'); git('config','user.name','Importer test'); git('remote','add','origin','https://github.com/pulse-compute/pulse.git');
  const put=(file,bytes)=>{mkdirSync(dirname(join(source,file)),{recursive:true});writeFileSync(join(source,file),bytes);};
  const contract=structuredClone(beta7Contract);
  for(const file of [...Object.keys(contract.rootRoutes),'docs/examples.md','docs/preview-scope.md','examples/README.md','examples/hello/README.md','docs/maintainers/testing.md']) put(file,'# Title\n\nRead only.\n');
  put('docs/reference/spec.json','{"sample":true}\n');
  for(const file of ['docs/internal/private.md','docs/deep/internal/private.json','docs/architecture/decisions/old.md','docs/AGENTS.md','packages/pulse/README.md']) put(file,'# Excluded\n');
  put('scripts/build-docs-site.cjs',"require('node:fs').writeFileSync('EXECUTED', 'bad'); throw Error('must never run');\n");
  put('package.json',JSON.stringify({scripts:{postinstall:'node scripts/build-docs-site.cjs'}}));
  const manifest={schemaVersion:'pulse.release-catalog.v1',repository:{type:'git',url:'git+https://github.com/pulse-compute/pulse.git',web:'https://github.com/pulse-compute/pulse'},releaseVersion:'1.2.3',documentation:{origin:'https://pulsecompute.io',basePath:'/',version:'v1.2.3',latestAlias:'latest',source:'docs/README.md'}};
  mutate({put,contract,manifest,source,git});
  put('release/pulse-release-manifest.json',JSON.stringify(manifest));
  if(!existsSync(join(source,'NO_CONTRACT')))put('release/documentation-sources.json',JSON.stringify(contract));
  git('add','.');git('commit','-qm','Fixture'); const commit=git('rev-parse','HEAD');git('tag','v1.2.3');
  const lock={schemaVersion:'pulse.website-source.v1',repository:'pulse-compute/pulse',commit,tag:'v1.2.3',releaseVersion:'1.2.3'};
  return {root,source,git,put,lock};
}
test('native contract imports immutable content read-only, excludes private/package inputs and records provenance',t=>{
  const f=fixture(t);const before=f.git('status','--porcelain');f.put('docs/untracked.md','# Poison\n');
  const imported=readImport(f);
  assert.equal(imported.receipt.contract.kind,'native');assert.equal(imported.receipt.resolvedTag,f.lock.commit);
  assert.equal(imported.pages.length,8);assert.equal(imported.assets.length,1);
  assert.ok(!imported.pages.some(p=>/internal|AGENTS|packages|untracked/.test(p.source)));
  assert.equal(imported.pages.find(p=>p.source==='docs/maintainers/testing.md').hiddenInSearch,true);
  assert.equal(imported.receipt.tree,f.git('rev-parse','HEAD^{tree}'));
  for(const p of imported.pages) assert.equal(p.sha256,sha256(execFileSync('git',['-C',f.source,'cat-file','blob',p.blob])));
  assert.equal(f.git('status','--porcelain','--untracked-files=no'),before);assert.ok(!existsSync(join(f.source,'EXECUTED')));
  const out=join(f.root,'website');writeImport(out,imported);
  const preview=readImport({...f,previewCommit:f.lock.commit});writeImport(out,preview);
  assert.equal(preview.receipt.tag,null);assert.equal(preview.receipt.prefix,'preview');
  assert.ok(!existsSync(join(out,'src/content/docs/latest')));assert.ok(!existsSync(join(out,'public/latest')));
  assert.ok(readFileSync(join(out,'src/content/docs/preview/index.md'),'utf8').includes('Unreleased source preview'));
  assert.ok(!existsSync(join(f.source,'EXECUTED')));
});
test('invalid selections fail before replacing prior generated output',t=>{
  const f=fixture(t);const out=join(f.root,'website');writeImport(out,readImport(f));
  const prior=readFileSync(join(out,'.pulse-content/import-manifest.json'),'utf8');
  const attempt=(options)=>{assert.throws(()=>writeImport(out,readImport(options)));assert.equal(readFileSync(join(out,'.pulse-content/import-manifest.json'),'utf8'),prior);};
  attempt({...f,lock:{...f.lock,commit:'b'.repeat(40)}});
  f.git('tag','-d',f.lock.tag);f.git('tag',f.lock.tag); // separately repoint tag to a different commit
  f.put('README.md','# Changed\n');f.git('add','.');f.git('commit','-qm','Different');f.git('tag','-f',f.lock.tag);f.git('checkout','--detach',f.lock.commit);attempt(f);
  f.git('tag','-f',f.lock.tag,f.lock.commit);f.put('README.md','# Dirty\n');attempt(f);
});
for(const [name,mutate,pattern] of [
 ['wrong repository identity',({manifest})=>{manifest.repository.web='https://github.com/other/repo';},/manifest/],
 ['wrong manifest',({manifest})=>{manifest.releaseVersion='1.2.4';},/manifest/],
 ['unknown contract',({contract})=>{contract.schemaVersion='unknown';},/contract/],
 ['missing legacy contract',({put})=>{put('NO_CONTRACT','');},/support only/],
 ['alias collision',({contract})=>{contract.routeAliases['api/']='preview-scope/';},/collision/],
 ['page collision',({put})=>{put('docs/api.md','# Collision\n');},/collision/],
 ['asset collision',({put})=>{put('docs/api/index.html','bad');},/collision/],
 ['symlink input',({source})=>{symlinkSync('../README.md',join(source,'docs/symlink.md'));},/regular source blob/],
 ['missing exclusions',({contract})=>{contract.excludedSegments=[];},/exclusions/],
 ['unsafe route',({contract})=>{contract.rootRoutes['API.md']='../escape/';},/Unsafe/],
 ['alias chain',({contract})=>{contract.routeAliases['old/']='alpha-scope/';},/not a hosted page/],
]) test(`rejects ${name}`,t=>{const f=fixture(t,mutate);assert.throws(()=>readImport(f),pattern);});
test('strict lock and path validation rejects shorthand, tags without versions and traversal',()=>{
  for(const value of ['../x','/x','a//b','a\\b','%2e%2e/x','a?x','a#x'])assert.throws(()=>safePath(value));
  assert.throws(()=>validateLock({commit:'abc'}));
  assert.throws(()=>validateContract({...beta7Contract,extra:true}));
});

test('legacy adapters are bounded to exact audited releases and cannot become preview fallbacks', async () => {
  const { legacyContract, beta7Commit, beta9Commit, beta9Contract, eligibleDoc } = await import('../scripts/source-contract.mjs');
  assert.equal(legacyContract(beta9Commit).kind, 'beta9-adapter');
  assert.equal(legacyContract(beta7Commit).kind, 'beta7-adapter');
  for (const sha of ['a'.repeat(40), beta9Commit.slice(0, 12)]) assert.throws(() => legacyContract(sha), /support only/);
  for (const sha of [beta7Commit, beta9Commit]) assert.throws(() => legacyContract(sha, true), /support only/);
  const baseline = JSON.parse(readFileSync(new URL('fixtures/beta9-baseline.json', import.meta.url)));
  const lock = JSON.parse(readFileSync(new URL('../source-lock.json', import.meta.url)));
  assert.equal(baseline.sourceCommit, beta9Commit);
  assert.equal(baseline.releaseVersion, '1.0.0-beta.9');
  assert.throws(() => legacyContract(lock.commit), /support only/, 'New released sources must supply their native contract');
  assert.deepEqual(beta9Contract.routeAliases, Object.fromEntries(baseline.routeAliases.map(({route,target}) => [route,target])));
  for (const source of ['docs/internal/plan.md','docs/AGENTS.md','docs/architecture/decisions/old.md','packages/pulse/README.md']) assert.equal(eligibleDoc(source, beta9Contract), false);
  assert.equal(baseline.archives.length, 7);
  assert.ok(baseline.archives.every((entry) => entry.productionStorageVerified === false));
});
