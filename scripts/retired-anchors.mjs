import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import publishedPolicy from '../src/data/retired-anchors.json' with { type: 'json' };
// An explicitly selected preview policy never changes the released policy.
/** @type {typeof publishedPolicy} */
export const policy = process.env.PULSE_RETIREMENT_POLICY
  ? JSON.parse(readFileSync(process.env.PULSE_RETIREMENT_POLICY, 'utf8')) : publishedPolicy;
export function validatePreviewRetirementPolicy(receipt, selected = policy, override = process.env.PULSE_RETIREMENT_POLICY) {
  if (!override) return;
  assert.equal(receipt.mode, 'unreleased-preview', 'Retirement policy override is preview-only');
  assert.equal(selected.schemaVersion, 'pulse.website-retired-anchors.v1');
  assert.equal(selected.comparisonCommit, receipt.commit, 'Preview retirement policy source mismatch');
  assert.equal(selected.publishedCommit, publishedPolicy.publishedCommit, 'Preview retirement history mismatch');
  assert.equal(selected.archiveSegment, publishedPolicy.archiveSegment, 'Preview retirement archive mismatch');
}
export const retirements = policy.entries;
const escape = (value) => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const archivedAnchor = (entry, anchor) => `https://pulsecompute.io/${policy.archiveSegment}/${entry.route}#${anchor}`;
export function retiredSections(source, used) {
  const entry = retirements.find((entry) => entry.source === source && entry.kind === 'section-retired');
  const missing = entry?.anchors.filter((anchor) => !used.has(anchor));
  if (!missing?.length) return '';
  return `<aside class="pulse-retirement" data-pagefind-ignore aria-label="Historical section links"><p>${escape(entry.reason)} The beta.7 sections remain at their exact-version URLs:</p><ul>${missing.map((anchor) => `<li id="${escape(anchor)}"><a href="${escape(archivedAnchor(entry, anchor))}">${escape(anchor)} — beta.7 historical section</a></li>`).join('')}</ul></aside>`;
}
