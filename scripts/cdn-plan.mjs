import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hash, json, verifyArtifact } from './artifact.mjs';
export function combinePolicies(policies, headerBudget) {
  if (!Number.isSafeInteger(headerBudget) || headerBudget < 1 || headerBudget > 65536 || !policies.length) throw new Error('Explicit reviewed CDN header budget required');
  const combine = (field) => {
    const merged = new Map();
    for (const policy of policies) {
      const value = policy[field]; if (!value || value.includes(',')) throw new Error('Invalid response policy');
      const seen = new Set();
      for (const part of value.split(';')) {
        const [name, ...tokens] = part.trim().split(/\s+/); if (!name) continue;
        if (seen.has(name) || !/^[a-z-]+$/.test(name) || !tokens.length) throw new Error('Duplicate/invalid CSP directive'); seen.add(name);
        if (tokens.some((token) => !/^'(?:self|none|wasm-unsafe-eval|unsafe-inline|sha256-[A-Za-z0-9+/]+=)'$/.test(token) && token !== 'data:')
            || tokens.includes("'unsafe-inline'") && name !== 'style-src-attr') throw new Error('Unreviewed CSP authority');
        const previous = merged.get(name);
        if (previous && (name === 'frame-ancestors' || tokens.includes("'none'") || previous.has("'none'")) && JSON.stringify([...previous].sort()) !== JSON.stringify([...new Set(tokens)].sort())) throw new Error('Incompatible CSP authority');
        merged.set(name, new Set([...(previous || []), ...tokens]));
      }
    }
    const csp = [...merged].map(([name, tokens]) => name + ' ' + [...tokens].sort().join(' ')).join('; ');
    if (Buffer.byteLength('Content-Security-Policy: ' + csp + '\r\n') > headerBudget) throw new Error('CSP exceeds reviewed CDN header budget');
    return csp;
  };
  const root = combine('contentSecurityPolicy'), demo = combine('demoContentSecurityPolicy');
  if (!root.includes("frame-ancestors 'none'") || !demo.includes("frame-ancestors 'self'")) throw new Error('Root/demo embedding authority required');
  return { schemaVersion: 'pulse.website-response-policy.v1', contentSecurityPolicy: root, demoContentSecurityPolicy: demo, headerBudget };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), candidates = []; let output, budget;
  for (let i = 0; i < args.length; i += 2) {
    if (!args[i + 1]) throw new Error('Missing policy argument');
    if (args[i] === '--artifact') candidates.push(verifyArtifact(resolve(args[i + 1])));
    else if (args[i] === '--output' && !output) output = resolve(args[i + 1]);
    else if (args[i] === '--header-budget' && budget === undefined) budget = Number(args[i + 1]);
    else throw new Error('Invalid policy arguments');
  }
  if (!output) throw new Error('Policy output required');
  const policy = combinePolicies(candidates.map((item) => JSON.parse(readFileSync(resolve(item.root, 'response-policy.json')))), budget);
  const plan = { ...policy, artifacts: candidates.map((item) => ({ artifactSha256: item.digest, websiteCommit: item.manifest.website.commit, sourceCommit: item.manifest.source.commit })) };
  writeFileSync(output, json(plan)); console.log(JSON.stringify({ policySha256: hash(json(plan)), artifacts: plan.artifacts, rootBytes: Buffer.byteLength(policy.contentSecurityPolicy), demoBytes: Buffer.byteLength(policy.demoContentSecurityPolicy) }));
}
