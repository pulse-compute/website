import { hash, cache, safePath, json } from './artifact.mjs';
import { extname } from 'node:path';
import { readFileSync } from 'node:fs';
const writerRetirement = JSON.parse(readFileSync(new URL('../pulse-writer-retirement.json', import.meta.url)));

export function previousWriterIdentity(record = writerRetirement) {
  if (record.schemaVersion !== 'pulse.documentation-writer-retirement.v1'
      || record.repository !== 'pulse-compute/pulse' || record.sourceRetirementBranch !== 'latest'
      || record.previousWorkflow?.id !== 328773030
      || record.previousWorkflow.path !== '.github/workflows/documentation-deploy.yml'
      || record.previousWorkflow.identityEvidence !== 'https://github.com/pulse-compute/pulse/actions/runs/37858976410'
      || record.historicalRefs !== 'may-still-contain-writer'
      || record.dispatchRequirement !== 'live-disabled-or-deleted-and-idle' || record.absencePolicy !== 'reject'
      || record.replacementRepository !== 'pulse-compute/website') throw new Error('Invalid reviewed previous-writer identity');
  return record.previousWorkflow;
}

// Original Pulse renderer response types, not the new website renderer's types.
const legacyType = path => ({ '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8' })[extname(path).toLowerCase()] || 'application/octet-stream';

export function ownerHandoff(config) {
  const r = config.cutover;
  if (r?.schemaVersion !== 'pulse.website-cutover.v3' || r.mode !== 'owner-attested-maintenance-window'
      || r.status !== 'approved' || r.attestedBy !== 'Nathan' || r.backup !== 'owner-retained-unverified'
      || r.recovery !== 'owner-managed' || r.downtimeAccepted !== true
      || r.writer?.previous !== 'pulse-compute/pulse' || r.writer.next !== config.repository
      || r.writer.disabledReportedByOwner !== true || r.writer.checkBeforeDispatch !== true
      || !['origin-legacy-receipt-before-docs-writes', 'origin-receipt-or-first-publication'].includes(r.exactVerification)
      || r.sourceCommit !== config.productionSource?.commit
      || !/^[a-f0-9]{40}$/.test(r.sourceCommit || '')
      || 'snapshotSha256' in r || 'oldRunsDrained' in r.writer) throw new Error('Invalid owner-attested handoff');
  return r;
}

// Read-only live gate; owner attestation never asserts a completed drain check.
export async function verifyPreviousWriterIdle(config, fetcher = fetch) {
  ownerHandoff(config);
  const identity = previousWriterIdentity();
  // Numeric identity survives source-file removal. Deleting latest does not
  // disable main, tags, historical refs or already-created runs.
  // Accept explicit GitHub deletion, never an absent/404 workflow response.
  const base = `https://api.github.com/repos/pulse-compute/pulse/actions/workflows/${identity.id}`;
  const read = async (url) => {
    const response = await fetcher(url, { redirect: 'error', signal: AbortSignal.timeout(20000), headers: { Accept: 'application/vnd.github+json' } });
    if (!response.ok) throw new Error(`Previous writer lookup failed: HTTP ${response.status}`);
    return response.json();
  };
  const workflow = await read(base);
  if (workflow.id !== identity.id || workflow.path !== identity.path) throw new Error('Previous writer identity differs');
  if (!['disabled_manually', 'disabled_inactivity', 'deleted'].includes(workflow.state)) throw new Error('Previous Pulse writer must remain disabled or deleted');
  for (const status of ['queued', 'in_progress', 'waiting', 'pending', 'requested']) {
    const runs = await read(`${base}/runs?status=${status}&per_page=1`);
    if (runs.total_count !== 0 || !Array.isArray(runs.workflow_runs) || runs.workflow_runs.length) throw new Error('Previous Pulse deployment is not idle');
  }
  return workflow.state === 'deleted' ? { deleted: true, idle: true } : { disabled: true, idle: true };
}

// Authenticate the existing exact tree against its original Pulse receipt.
// This is an origin read at dispatch, not a backup or a new preservation receipt.
export async function originExactProof(candidate, config, adapter) {
  ownerHandoff(config);
  const { releaseVersion: version, commit } = candidate.manifest.source;
  if (commit !== config.productionSource.commit || version !== config.productionSource.releaseVersion) throw new Error('Origin proof source differs');
  const receiptPath = `deployments/v${version}.json`;
  const stored = await adapter.read(`${config.objectPrefix}/${receiptPath}`);
  if (!stored) return websiteExactProof(candidate, config, adapter);
  const r = JSON.parse(stored.body), prefix = `v${version}/`;
  if (r.schemaVersion !== 'pulse.documentation-deployment-receipt.v1' || r.releaseVersion !== version
      || r.releaseTag !== `v${version}` || r.source?.commit !== commit
      || ![`v${version}`, `refs/tags/v${version}`].includes(r.source?.ref)
      || r.objectPrefix !== config.objectPrefix || r.exactVersionRoot !== `v${version}`
      || !Array.isArray(r.objects) || !r.objects.length || r.exactVersionObjectCount !== r.objects.length) throw new Error('Origin receipt identity differs');
  const paths = r.objects.map((e) => e.relativePath);
  if (new Set(paths).size !== paths.length || JSON.stringify(paths) !== JSON.stringify([...paths].sort((a,b) => a.localeCompare(b)))) throw new Error('Origin receipt inventory differs');
  if (hash(Buffer.from(r.objects.map((e) => `${e.sha256}  ${e.relativePath}\n`).join(''))) !== r.exactVersionTreeSha256) throw new Error('Origin receipt tree digest differs');
  const objects = [];
  for (const e of r.objects) {
    safePath(e.relativePath);
    if (!e.relativePath.startsWith(prefix) || !/^[a-f0-9]{64}$/.test(e.sha256 || '') || !Number.isSafeInteger(e.bytes) || e.bytes < 0) throw new Error('Invalid origin receipt object');
    const actual = await adapter.read(`${config.objectPrefix}/${e.relativePath}`);
    if (!actual || actual.body.length !== e.bytes || hash(actual.body) !== e.sha256
        || actual.cacheControl !== cache.immutable || actual.contentType !== legacyType(e.relativePath)) throw new Error(`Origin exact bytes/metadata differ: ${e.relativePath}`);
    objects.push({ path: e.relativePath, bytes: e.bytes, sha256: e.sha256, contentType: actual.contentType, cacheControl: actual.cacheControl });
  }
  for (const file of ['index.html', 'getting-started/index.html', 'reference/cli/index.html', 'release-manifest.json', 'site-version-manifest.json']) {
    if (!paths.includes(prefix + file)) throw new Error(`Origin receipt missing ${file}`);
  }
  return { receiptPath, receiptSha256: hash(stored.body), sourceCommit: commit, objects };
}

// A new publication receipt describes website bytes, never a fabricated legacy
// deployment. Existing receipts take precedence over a newly rendered candidate.
async function websiteExactProof(candidate, config, adapter) {
  const { releaseVersion, commit, tag } = candidate.manifest.source;
  const receiptPath = `deployments/website-exact/${tag}.json`;
  const stored = await adapter.read(`${config.objectPrefix}/${receiptPath}`);
  let proof, body;
  if (stored) {
    if (stored.contentType !== 'application/json; charset=utf-8' || stored.cacheControl !== cache.immutable) throw new Error('Website exact receipt metadata differs');
    proof = JSON.parse(stored.body); body = stored.body;
    if (proof.schemaVersion !== 'pulse.website-first-publication.v1' || proof.sourceCommit !== commit
        || proof.releaseVersion !== releaseVersion || !/^[a-f0-9]{64}$/.test(proof.artifactSha256 || '')
        || !/^[a-f0-9]{40}$/.test(proof.websiteCommit || '') || !Array.isArray(proof.objects) || !proof.objects.length) throw new Error('Website exact receipt identity differs');
  } else {
    if (await adapter.read(`${config.objectPrefix}/deployments/exact/${tag}.json`)) throw new Error('Existing preservation receipt requires its reviewed preservation path');
    if (!candidate.manifest.exactObjects?.length) throw new Error('First publication requires a checked artifact with an exact snapshot; historical receipt required for older artifacts');
    proof = { schemaVersion: 'pulse.website-first-publication.v1', releaseVersion, sourceCommit: commit,
      websiteCommit: candidate.manifest.website.commit, artifactSha256: candidate.digest, objects: candidate.manifest.exactObjects };
    body = json(proof);
  }
  const paths = proof.objects.map(e => e.path);
  if (new Set(paths).size !== paths.length || JSON.stringify(paths) !== JSON.stringify([...paths].sort())) throw new Error('Website exact inventory differs');
  for (const file of ['index.html', 'getting-started/index.html', 'reference/cli/index.html', 'release-manifest.json', 'site-version-manifest.json', 'pagefind/pagefind.js', 'favicon.svg']) {
    if (!paths.includes(`${tag}/${file}`)) throw new Error(`Website exact receipt missing ${file}`);
  }
  for (const e of proof.objects) {
    safePath(e.path);
    if (!e.path.startsWith(`${tag}/`) || !/^[a-f0-9]{64}$/.test(e.sha256 || '') || !Number.isSafeInteger(e.bytes) || e.bytes < 0
        || e.cacheControl !== cache.immutable || typeof e.contentType !== 'string') throw new Error('Invalid website exact object');
    const actual = await adapter.read(`${config.objectPrefix}/${e.path}`);
    if ((!actual && stored) || (actual && (actual.body.length !== e.bytes || hash(actual.body) !== e.sha256
        || actual.contentType !== e.contentType || actual.cacheControl !== e.cacheControl))) throw new Error(`Immutable exact collision or missing published object: ${e.path}`);
  }
  if (!stored) {
    if (!adapter.listExact) throw new Error('First publication requires scoped exact inventory read');
    for (const path of await adapter.listExact(tag)) if (!paths.includes(path)) throw new Error(`Unreceipted exact object outside candidate: ${path}`);
  }
  return { receiptPath, receiptSha256: hash(body), sourceCommit: commit, objects: proof.objects,
    ...(stored ? {} : { pending: { body, entry: { path: receiptPath, bytes: body.length, sha256: hash(body), contentType: 'application/json; charset=utf-8', cacheControl: cache.immutable } } }) };
}
