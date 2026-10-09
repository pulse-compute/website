import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveProofLink } from '../scripts/remark-pulse.mjs';

test('source-relative links use proof pages while retaining query and fragment', () => {
  assert.equal(resolveProofLink('../API.md?mode=read#ctxfetch', 'docs/README.md'), '/latest/api/?mode=read#ctxfetch');
  assert.equal(resolveProofLink('../../docs/getting-started.md#requirements', 'examples/01-hello-json/README.md'), '/latest/getting-started/#requirements');
  assert.equal(resolveProofLink('../reference/cli.md#pulse-report', 'docs/guides/project-lifecycle.md'), '/latest/reference/cli/#pulse-report');
});
test('unselected docs resolve to the pinned exact release, non-hosted files to the pinned source', () => {
  assert.equal(resolveProofLink('./guides/events.md#event-context', 'docs/README.md'), 'https://pulsecompute.io/v1.0.0-beta.7/guides/events/#event-context');
  assert.equal(resolveProofLink('./reference/cli-spec.json', 'docs/README.md'), 'https://pulsecompute.io/v1.0.0-beta.7/reference/cli-spec.json');
  assert.equal(resolveProofLink('../../packages/pulse/README.md', 'docs/packages/pulse.md'), 'https://github.com/pulse-compute/pulse/blob/be650c7a98ce7f0602c737d9ea6c08e2a8fcc0eb/packages/pulse/README.md');
  assert.equal(resolveProofLink('./internal/notes.md', 'docs/README.md'), 'https://github.com/pulse-compute/pulse/blob/be650c7a98ce7f0602c737d9ea6c08e2a8fcc0eb/docs/internal/notes.md');
});
test('absolute product-doc links bind to the selected release; unrelated URLs remain intact', () => {
  assert.equal(resolveProofLink('https://pulsecompute.io/latest/api/?x=1#ctxfetch', 'docs/README.md'), '/latest/api/?x=1#ctxfetch');
  assert.equal(resolveProofLink('https://pulsecompute.io/latest/reference/diagnostics/#PULSE010', 'docs/README.md'), 'https://pulsecompute.io/v1.0.0-beta.7/reference/diagnostics/#PULSE010');
  for (const value of ['#handler', 'https://example.com/a?b#c', 'mailto:hello@example.com']) assert.equal(resolveProofLink(value, 'API.md'), value);
});
