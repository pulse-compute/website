import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
test('legacy baseline audit rejects renderer-free source before writing evidence', () => {
  const root = mkdtempSync(join(tmpdir(), 'pulse-baseline-boundary-'));
  try {
    const out = join(root, 'baseline.json');
    const run = spawnSync(process.execPath, ['scripts/capture-source-baseline.cjs', '--source', root, '--out', out], { encoding: 'utf8' });
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /Source-contract-only revisions are unsupported/);
    assert.equal(existsSync(out), false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
