import policy from '../src/data/retired-anchors.json' with { type: 'json' };
export const retirements = policy.entries;
const escape = (value) => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const archivedAnchor = (entry, anchor) => `https://pulsecompute.io/${policy.archiveSegment}/${entry.route}#${anchor}`;
export function retiredSections(source, used) {
  const entry = retirements.find((entry) => entry.source === source && entry.kind === 'section-retired');
  const missing = entry?.anchors.filter((anchor) => !used.has(anchor));
  if (!missing?.length) return '';
  return `<aside class="pulse-retirement" data-pagefind-ignore aria-label="Historical section links"><p>${escape(entry.reason)} The beta.7 sections remain at their exact-version URLs:</p><ul>${missing.map((anchor) => `<li id="${escape(anchor)}"><a href="${escape(archivedAnchor(entry, anchor))}">${escape(anchor)} — beta.7 historical section</a></li>`).join('')}</ul></aside>`;
}
