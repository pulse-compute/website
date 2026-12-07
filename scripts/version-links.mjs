import { safePath } from './source-contract.mjs';
export function validateVersionLinks(catalog, lock, publishedSource) {
  if (catalog.schemaVersion !== 'pulse.website-version-links.v1' || catalog.origin !== 'https://pulsecompute.io'
      || catalog.latest !== lock.releaseVersion || catalog.source?.commit !== lock.commit || !/^[a-f0-9]{40}$/.test(catalog.source?.commit)
      || catalog.source?.path !== 'release/documentation-versions.json' || !/^[a-f0-9]{64}$/.test(catalog.source?.sha256)
      || !Array.isArray(catalog.versions)) throw new Error('Version link catalog must match the published source lock');
  const seen = new Set();
  for (const entry of catalog.versions) {
    safePath(entry.segment);
    if (entry.segment !== `v${entry.version}` || !/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(entry.version)
        || !['current', 'archived'].includes(entry.status) || !/^\d{4}-\d{2}-\d{2}$/.test(entry.releasedAt)
        || !['alpha', 'beta', 'rc', 'stable'].includes(entry.channel) || seen.has(entry.version)) throw new Error('Invalid or duplicate exact-version link');
    seen.add(entry.version);
  }
  const current = catalog.versions.filter((entry) => entry.status === 'current');
  if (current.length !== 1 || current[0].version !== lock.releaseVersion) throw new Error('Ambiguous current hosted version');
  if (publishedSource && (catalog.source.sha256 !== publishedSource.sha256 || catalog.source.path !== publishedSource.path
      || catalog.latest !== publishedSource.latest || JSON.stringify(catalog.versions) !== JSON.stringify(publishedSource.versions))) {
    throw new Error('Website exact-version links differ from the immutable published catalog');
  }
  return catalog;
}
