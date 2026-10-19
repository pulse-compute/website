// Explicit execution of a trusted checkout. Never imported by the website build.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, readdirSync, existsSync, symlinkSync, realpathSync, rmSync } from 'node:fs';
import { resolve, join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { reportExamples, reportPayload, hash } from './example-reports.mjs';
const args = process.argv.slice(2), option = name => args[args.indexOf(name) + 1];
if (!args.includes('--trusted-source') || !args.includes('--source') || !args.includes('--out')) throw new Error('Usage: --trusted-source --source <clean trusted checkout> --out <new external bundle directory>');
const source = resolve(option('--source')), out = resolve(option('--out'));
if (out === source || out.startsWith(source + '/') || existsSync(out)) throw new Error('Use a new output directory outside the Pulse source tree');
const git = (...a) => execFileSync('git', ['-C', source, ...a], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
if (git('status', '--porcelain', '--untracked-files=no').trim()) throw new Error('Source has tracked changes');
const commit = git('rev-parse', 'HEAD').trim(), tree = git('rev-parse', 'HEAD^{tree}').trim();
const scratch = mkdtempSync(join(tmpdir(), 'pulse-example-reports-'));
try {
  // All compiler outputs live in this disposable archive, not the source tree.
  const archive = execFileSync('git', ['-C', source, 'archive', commit], { maxBuffer: 256 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', scratch], { input: archive });
  const linkDependencies = directory => {
    const original = join(source, relative(scratch, directory), 'node_modules');
    if (existsSync(original)) {
      const destination = join(directory, 'node_modules'); mkdirSync(destination);
      const link = (from, to) => {
        const physical = realpathSync(from), local = relative(source, physical);
        const target = /^(?:packages|wasm\/packages)\/[^/]+$/.test(local) ? join(scratch, local) : physical;
        symlinkSync(target, to, 'dir');
      };
      for (const entry of readdirSync(original)) {
        if (entry.startsWith('@')) {
          mkdirSync(join(destination, entry));
          for (const child of readdirSync(join(original, entry))) link(join(original, entry, child), join(destination, entry, child));
        } else if (existsSync(join(original, entry))) link(join(original, entry), join(destination, entry));
      }
    }
    for (const e of readdirSync(directory, { withFileTypes: true })) if (e.isDirectory() && e.name !== 'node_modules') linkDependencies(join(directory, e.name));
  };
  linkDependencies(scratch);
  // Rebuild ignored package outputs from this exact source, never reuse stale dist.
  execFileSync(process.execPath, [join(scratch, 'node_modules/typescript/bin/tsc'), '-b', 'tsconfig.workspace.json'], { cwd: scratch, stdio: 'inherit', timeout: 600000 });
  const pages = git('ls-tree', '-r', '--name-only', commit, 'examples').trim().split('\n')
    .filter(p => p.endsWith('/README.md')).map(sourcePath => ({ source: sourcePath, markdown: readFileSync(join(scratch, sourcePath), 'utf8') }));
  const examples = reportExamples(pages);
  if (!examples.length) throw new Error('No report-enabled example templates');
  const codec = createRequire(import.meta.url)(join(scratch, 'wasm/packages/cli/src/internal/report/encoding.js'));
  mkdirSync(out, { recursive: true });
  const reports = [];
  for (const example of examples) {
    console.log(`Capturing ${example.project}${example.profile ? ' (' + example.profile + ')' : ''}`);
    const run = command => execFileSync(process.execPath, [join(scratch, 'wasm/scripts/pulse.cjs'), ...command], {
      cwd: join(scratch, example.project), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600000,
    });
    const built = JSON.parse(run(example.prepare));
    if (built.status !== 'built') throw new Error('Build did not complete');
    const artifact = '.pulse-docs-build/pulse-build.json';
    const buildManifest = () => JSON.parse(readFileSync(join(scratch, example.project, artifact), 'utf8'));
    const attempts = [{ status: built.status, reportEvidence: buildManifest().reportEvidence ?? 'completed' }];
    // Package guest compilation can populate a generated cache on first use.
    // Preserve the invalidated attempt; accept only a subsequent completed seal.
    if (buildManifest().reportEvidence?.reason === 'REPORT_STALE_INPUTS') {
      console.warn(`Retrying ${example.project}: first build changed retained inputs`);
      const retry = JSON.parse(run(example.prepare));
      attempts.push({ status: retry.status, reportEvidence: buildManifest().reportEvidence ?? 'completed' });
    }
    if (!buildManifest().reportCompletion) throw new Error(`No completed report evidence: ${JSON.stringify(attempts)}`);
    const capsule = run(['report', '--artifact', artifact, '--json']);
    run(['report', '--artifact', artifact, '--html', '--out', 'report.html']);
    const html = readFileSync(join(scratch, example.project, '.pulse-docs-build/report.html'), 'utf8');
    const payload = reportPayload(html);
    const decoded = codec.decode(JSON.parse(payload));
    // The viewer wraps the semantic capsule with presentation metadata.
    assert.deepEqual(decoded.capsule ?? decoded, JSON.parse(capsule));
    const stem = example.project.slice(9).replaceAll('/', '-');
    const htmlFile = stem + '.html', capsuleFile = stem + '.json';
    writeFileSync(join(out, htmlFile), html); writeFileSync(join(out, capsuleFile), capsule);
    reports.push({ ...example, attempts, htmlFile, capsuleFile, htmlSha256: hash(html), capsuleSha256: hash(capsule), payloadSha256: hash(payload) });
  }
  if (git('rev-parse', 'HEAD').trim() !== commit || git('status', '--porcelain', '--untracked-files=no').trim()) throw new Error('Source changed during capture');
  writeFileSync(join(out, 'manifest.json'), JSON.stringify({ schemaVersion: 'pulse.website-example-reports.v1', commit, tree,
    manifestSha256: hash(readFileSync(join(scratch, 'release/pulse-release-manifest.json'))),
    lockSha256: hash(readFileSync(join(scratch, 'pnpm-lock.yaml'))), node: process.version,
    trust: 'Locally captured from a trusted source checkout and installed dependencies; hashes establish integrity, not authentication.', reports }, null, 2) + '\n');
  console.log(`Captured ${reports.length} reports at ${commit} in ${out}`);
} catch (error) { console.error(`Capture scratch retained for diagnosis: ${scratch}`); throw error; }
rmSync(scratch, { recursive: true, force: true });
