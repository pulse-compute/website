// Website-only reference layouts; never change source bytes.
const sources = new Set(['API.md', 'docs/reference/diagnostics.md', 'docs/reference/environment.md']);
const html = value => ({ type: 'html', value });
const text = node => node.value || node.children?.map(text).join('') || '';
export function referencePresentation(tree, source) {
  if (source === 'docs/reference/native-build-optimization.md') {
    tree.children = tree.children.flatMap(node => node.type === 'table' ? [
      html('<div class="pulse-optimization-table" role="region" aria-label="Native optimization recipes" tabindex="0">'),
      node, html('</div>'),
    ] : [node]);
    return;
  }
  if (!sources.has(source)) return;
  const nodes = tree.children;
  // Older pinned sources list provider overrides before public project settings.
  // Reorder their index and tooling blocks without rewriting any entry content.
  if (source === 'docs/reference/environment.md') {
    const rank = name => name === 'PULSE_PROFILE' ? 0 : ['PULSE_FASTLY_BIN', 'PULSE_VICEROY_BIN'].includes(name) ? 1 : 2;
    for (const node of nodes) if (node.type === 'table' && text(node.children[0]).startsWith('VariableScope')) {
      const [head, ...rows] = node.children;
      node.children = [head, ...rows.sort((a, b) => rank(text(a.children[0])) - rank(text(b.children[0])))];
    }
    const start = nodes.findIndex(n => n.type === 'heading' && n.data?.hProperties?.id === 'supported-tooling-configuration');
    const end = nodes.findIndex((n, i) => i > start && n.type === 'heading' && n.depth === 2);
    if (start >= 0 && end > start) {
      const first = nodes.findIndex((n, i) => i > start && i < end && n.type === 'heading' && n.depth === 3);
      if (first >= 0) {
        const blocks = [];
        for (const node of nodes.slice(first, end)) {
          if (node.type === 'heading' && node.depth === 3) blocks.push([]);
          blocks.at(-1).push(node);
        }
        blocks.sort((a, b) => rank(text(a[0])) - rank(text(b[0])));
        // New source contracts already have separate provider headings.
        const grouped = blocks.flatMap((block, index) => {
          const name = text(block[0]);
          const label = index === 0 && rank(name) === 0 ? 'Public Pulse project configuration'
            : rank(name) === 1 && (index === 0 || rank(text(blocks[index - 1][0])) !== 1) ? 'Fastly and Viceroy tooling' : null;
          return label ? [html(`<p class="pulse-reference-group"><strong>${label}</strong></p>`), ...block] : block;
        });
        nodes.splice(first, end - first, ...grouped);
      }
    }
  }
  const result = [html('<div class="pulse-reference">')];
  let opened = false;
  for (const node of nodes) {
    const depth = source === 'API.md' ? 2 : 3;
    if (opened && ((node.type === 'heading' && node.depth <= depth) || (node.type === 'html' && node.value.includes('pulse-reference-group')))) {
      result.push(html('</details>')); opened = false;
    }
    const entry = node.type === 'heading' && node.depth === depth
      && (source !== 'API.md' || node.data?.hProperties?.id !== 'context-at-a-glance');
    if (entry) {
      result.push(html('<details class="pulse-reference-entry"><summary>'), node, html('</summary>'));
      opened = true;
    } else result.push(node);
  }
  if (opened) result.push(html('</details>'));
  result.push(html('</div>'));
  tree.children = result;
}
