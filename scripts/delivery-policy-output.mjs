import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { hash, json } from './artifact.mjs';

// Called only after retained artifact/selection verification. This exports
// candidate evidence; it never calculates or applies an active CDN policy union.
export function writeDeliveryPolicy(candidate, { phase, verifyOnly, reportPath, binding = null, summaryPath }) {
  if (!['landing', 'docs'].includes(phase) || typeof verifyOnly !== 'boolean') throw new Error('Invalid policy output phase/mode');
  if (binding && (binding.candidateDigest !== candidate.digest || binding.commit !== candidate.manifest.website.commit
      || binding.runId !== candidate.manifest.build?.runId || binding.attempt !== candidate.manifest.build?.attempt)) {
    throw new Error('Policy output selection binding mismatch');
  }
  const bytes = readFileSync(join(candidate.root, 'response-policy.json'));
  const policySha256 = hash(bytes);
  if (policySha256 !== candidate.manifest.evidence.find(entry => entry.path === 'response-policy.json')?.sha256) {
    throw new Error('Policy output evidence mismatch');
  }
  const policy = JSON.parse(bytes);
  const hashes = value => {
    if (typeof value !== 'string' || !value) throw new Error('Missing retained response policy');
    return Object.fromEntries(['script-src', 'style-src'].map(name => [name,
      (value.split(';').map(part => part.trim()).find(part => part.startsWith(name + ' ')) || '')
        .match(/'sha256-[A-Za-z0-9+/]+=+'/g) || []]));
  };
  const provenance = {
    schemaVersion: 'pulse.website-delivery-policy.v1', scope: 'selected-artifact-only',
    cdnApplication: 'not-established-by-this-export', phase, verifyOnly,
    websiteCommit: candidate.manifest.website.commit, sourceCommit: candidate.manifest.source.commit,
    artifactSha256: candidate.digest, build: candidate.manifest.build, policySha256,
    ...(binding ? { retainedArtifact: { id: binding.artifactId, archiveDigest: binding.archiveDigest } } : {}),
    hashes: { root: hashes(policy.contentSecurityPolicy), demo: hashes(policy.demoContentSecurityPolicy) },
  };
  const output = dirname(reportPath);
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, 'response-policy.json'), bytes);
  writeFileSync(join(output, 'response-policy-provenance.json'), json(provenance));
  if (summaryPath) appendFileSync(summaryPath, `\n### Selected artifact response policy\n\nWebsite: \`${provenance.websiteCommit}\`\n\nPhase: \`${phase}\`; verify-only: \`${verifyOnly}\`\n\nCandidate SHA-256: \`${candidate.digest}\`\n\nPolicy file SHA-256: \`${policySha256}\`\n\nExact policy and script/style hashes: \`response-policy.json\` and \`response-policy-provenance.json\` in this run's delivery artifact.\n\nCandidate evidence only; this does not establish CDN application or a union with other deployed phases. See storage, freshness and readiness results separately.\n`);
  return provenance;
}
