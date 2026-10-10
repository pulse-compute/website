import { appendFileSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { verifyArtifact, json } from './artifact.mjs';
const repository = 'pulse-compute/website', workflow = '.github/workflows/checks.yml';
export function validateRun(run, commit) {
  if (!/^[a-f0-9]{40}$/.test(commit || '') || run.head_sha !== commit || run.event !== 'push' || run.head_branch !== 'main'
      || run.repository?.full_name !== repository || run.head_repository?.full_name !== repository
      || run.path !== workflow || run.status !== 'completed' || run.conclusion !== 'success'
      || !Number.isSafeInteger(run.id) || run.id < 1 || !Number.isSafeInteger(run.run_attempt) || run.run_attempt < 1) throw new Error('Artifact must come from successful same-repository main-push checks');
}
export function validateArtifact(artifact, run, now = Date.now()) {
  const name = `website-${run.head_sha}-${run.id}-${run.run_attempt}`;
  if (artifact.name !== name || artifact.expired !== false || !Number.isSafeInteger(artifact.id) || artifact.id < 1
      || !Number.isFinite(Date.parse(artifact.expires_at)) || Date.parse(artifact.expires_at) <= now || !/^sha256:[a-f0-9]{64}$/.test(artifact.digest || '')
      || artifact.workflow_run?.id !== run.id || artifact.workflow_run?.head_sha !== run.head_sha
      || artifact.workflow_run?.head_branch !== 'main') throw new Error('Artifact identity, attempt, digest or retention mismatch');
}
export function githubApi(token, fetcher = fetch) {
  if (!token) throw new Error('Read-only GitHub token required');
  return async (path) => {
    if (!path.startsWith('/')) throw new Error('Invalid GitHub API path');
    const response = await fetcher(`https://api.github.com/repos/${repository}${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, redirect: 'error', signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`GitHub artifact lookup failed: HTTP ${response.status}`);
    return response.json();
  };
}
export async function selectArtifact(commit, api) {
  if (!/^[a-f0-9]{40}$/.test(commit || '')) throw new Error('Select full website SHA');
  const { workflow_runs: runs } = await api(`/actions/workflows/checks.yml/runs?head_sha=${commit}&event=push&status=success&per_page=100`);
  for (const run of runs) {
    try { validateRun(run, commit); } catch { continue; }
    const artifacts = [];
    for (let page = 1; page <= 10; page++) {
      const response = await api(`/actions/runs/${run.id}/artifacts?per_page=100&page=${page}`);
      artifacts.push(...response.artifacts); if (response.artifacts.length < 100) break;
    }
    const accepted = artifacts.filter((artifact) => { try { validateArtifact(artifact, run); return true; } catch { return false; } });
    if (accepted.length > 1) throw new Error('Ambiguous checked artifact');
    if (accepted.length === 1) return { schemaVersion: 'pulse.website-artifact-binding.v1', repository, commit, runId: run.id, attempt: run.run_attempt,
      artifactId: accepted[0].id, archiveDigest: accepted[0].digest, name: accepted[0].name };
  }
  throw new Error('No retained successful main-push artifact; rebuild/recheck through a reviewed source PR');
}
export async function verifyBinding(binding, candidate, token, api = githubApi(token)) {
  if (binding.schemaVersion !== 'pulse.website-artifact-binding.v1' || binding.repository !== repository || binding.commit !== candidate.manifest.website.commit
      || !binding.candidateDigest || binding.candidateDigest !== candidate.digest) throw new Error('Reviewed artifact binding mismatch');
  const run = await api(`/actions/runs/${binding.runId}`); validateRun(run, binding.commit);
  if (run.run_attempt !== binding.attempt) throw new Error('Workflow rerun changed selected attempt; select again');
  const artifact = await api(`/actions/artifacts/${binding.artifactId}`); validateArtifact(artifact, run);
  if (artifact.name !== binding.name || artifact.digest !== binding.archiveDigest) throw new Error('Retained artifact changed after selection');
  if (JSON.stringify(candidate.manifest.build) !== JSON.stringify({ runId: binding.runId, attempt: binding.attempt, event: 'push' }) || !candidate.manifest.production) throw new Error('Candidate is not the selected production build');
  return binding;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const action = process.argv[2];
  if (action === 'select') {
    const commit = process.env.SELECTED_WEBSITE_COMMIT;
    // A retained old main commit is valid for rollback; PR/fork commits are not.
    if (!/^[a-f0-9]{40}$/.test(commit || '')) throw new Error('Select full website SHA');
    execFileSync('git', ['merge-base', '--is-ancestor', commit, 'HEAD']);
    const binding = await selectArtifact(commit, githubApi(process.env.GITHUB_TOKEN));
    writeFileSync('artifact-binding.json', json(binding));
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `run_id=${binding.runId}\nartifact_id=${binding.artifactId}\n`);
    console.log(JSON.stringify(binding));
  } else if (action === 'bind') {
    const candidate = verifyArtifact(resolve(process.argv[3]));
    const binding = JSON.parse(readFileSync('artifact-binding.json')); binding.candidateDigest = candidate.digest;
    await verifyBinding(binding, candidate, process.env.GITHUB_TOKEN);
    writeFileSync('artifact-binding.json', json(binding));
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `Selected website: \`${binding.commit}\`\n\nPulse source: \`${candidate.manifest.source.commit}\` (${candidate.manifest.source.tag})\n\nArtifact: ${binding.artifactId}, run ${binding.runId}, attempt ${binding.attempt}\n\nCandidate SHA-256: \`${binding.candidateDigest}\`\n\nArchive SHA-256: \`${binding.archiveDigest}\`\n`);
  } else throw new Error('Use select or bind <artifact directory>');
}
