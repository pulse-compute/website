import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateConfig } from '../scripts/delivery.mjs';
import { cutoverGate } from '../scripts/cutover.mjs';
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
test('checks cannot receive deployment authority and seal only after artifact/frontend checks', () => {
  const checks = read('.github/workflows/checks.yml');
  assert.ok(!/pull_request_target|secrets\.|environment:|id-token:|scripts\/deliver/.test(checks));
  for (const command of ['npm test', 'npm run check', 'npm run build', 'npm run verify:import', 'npm run verify:docs', 'npm run test:docs']) assert.ok(checks.indexOf(command) < checks.indexOf('npm run artifact:seal'));
  const rendering = checks.split('\n  check:\n')[1];
  assert.ok(rendering.indexOf('Browser checks under artifact CSP') < rendering.indexOf('actions/upload-artifact'));
  assert.match(rendering, /needs: example-reports/);
  assert.match(rendering, /PULSE_EXAMPLE_REPORTS: .pulse-example-reports/);
  const capture = checks.split('\n  check:\n')[0];
  assert.ok(capture.indexOf('Bind explicit execution authority') < capture.indexOf('npm ci'));
  assert.match(capture, /e69e4b6f1381a05bf0ee0b9b4c6385d2acefb20c/);
  assert.match(capture, /v1\.0\.0-beta\.10/);
  assert.match(capture, /--trusted-source --source .pulse-source/);
  assert.match(capture, /--frozen-lockfile --ignore-scripts/);
  assert.ok(!rendering.includes('capture-example-reports.mjs'));
  assert.match(checks, /persist-credentials: false/); assert.match(checks, /retention-days: 90/);
});
test('manual delivery selects retained bytes before protected approval; protected job never installs/builds selected code', () => {
  const deploy = read('.github/workflows/website-deploy.yml'), [select, protectedJob] = deploy.split('\n  deploy:\n');
  assert.match(select, /scripts\/github-artifact.mjs bind/); assert.ok(!select.includes('secrets.'));
  assert.match(protectedJob, /environment: website-production/); assert.match(protectedJob, /ref: \$\{\{ github.sha \}\}/);
  assert.ok(!/npm ci|npm install|npm run build|source:fetch|workflow_run:|pull_request/.test(protectedJob));
  assert.match(protectedJob, /--binding/); assert.match(deploy, /cancel-in-progress: false/);
  for (const text of [read('.github/workflows/checks.yml'), deploy]) for (const match of text.matchAll(/uses: ([^\s]+)/g)) assert.match(match[1], /^[a-z-]+\/[a-z-]+@[a-f0-9]{40}$/);
  const config = validateConfig(JSON.parse(read('deployment.json')));
  if (config.productionEnabled) {
    assert.equal(config.activeWriter, config.repository); cutoverGate(config);
  } else assert.equal(config.activeWriter, 'pulse-compute/pulse');
});
test('recovery and staging use protected current-main tooling; public browser has no provider secrets', () => {
  const recovery = read('.github/workflows/website-recovery.yml'), staging = read('.github/workflows/website-stage.yml');
  for (const [text, name] of [[recovery, 'website-recovery'], [staging, 'website-staging']]) {
    assert.match(text, /workflow_dispatch:/); assert.ok(!/pull_request_target|workflow_run:|id-token:/.test(text));
    assert.ok(text.includes('environment: ' + name)); assert.match(text, /cancel-in-progress: false/);
    for (const match of text.matchAll(/uses: ([^\s]+)/g)) assert.match(match[1], /^[a-z-]+\/[a-z-]+@[a-f0-9]{40}$/);
    assert.ok(!text.split('\n  select:\n')[1].split('\n  recover:\n')[0].split('\n  deploy:\n')[0].includes('secrets.'));
  }
  const protectedStage = staging.split('\n  deploy:\n')[1].split('\n  browser:\n')[0], browser = staging.split('\n  browser:\n')[1];
  assert.ok(!/npm ci|npm run build|source:fetch/.test(protectedStage)); assert.ok(!/secrets\.|FASTLY_|environment:/.test(browser));
  assert.match(protectedStage, /--mutable-only true/); assert.match(browser, /check-staging-browser/);
  const config = JSON.parse(read('staging.json')); assert.equal(config.stagingEnabled, false); assert.equal(config.productionEnabled, false);
  const production = JSON.parse(read('deployment.json'));
  if (production.cutover !== null) cutoverGate(production);
});
test('every delivery path forwards explicit purge and verification choices and reports pending freshness', () => {
  const deploy = read('.github/workflows/website-deploy.yml');
  assert.match(deploy, /purge_mode:[\s\S]*default: manual[\s\S]*options: \[automatic, manual\]/);
  assert.match(deploy, /verify_only:[\s\S]*type: boolean[\s\S]*default: false/);
  const calls = deploy.split('\n').filter((line) => line.includes('node scripts/deliver.mjs'));
  assert.equal(calls.length, 4);
  for (const call of calls) {
    assert.ok(call.includes('--purge-mode "$PURGE_MODE"'));
    assert.ok(call.includes('--verify-only "$VERIFY_ONLY"'));
  }
  assert.match(deploy, /Public freshness: \$\{report\.freshness\?\.status/);
  assert.match(deploy, /Readiness: \$\{report\.readiness\?\.status/);
  const command = read('scripts/deliver.mjs');
  assert.ok(!command.includes('await responsePolicyGate(candidate'), 'No pre-upload live CSP gate');
  assert.match(command, /responsePolicyGate\(checked, config, fetch, phase\)/);
  assert.ok(!deploy.includes('workflow_run:') && !deploy.includes('\n  push:'));
});

