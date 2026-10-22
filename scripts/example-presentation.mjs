import { readFileSync } from 'node:fs';
const html = value => ({ type: 'html', value });
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export function examplePresentation(tree, source, markdown, reports) {
  if (!source?.startsWith('examples/') || !markdown.includes('<!-- pulse-example-template:v1 -->')) return;
  const views = ['Code', 'Inspect', 'Doctor', 'Report'];
  const label = node => node.type === 'heading' && node.depth === 2 ? node.children.map(n => n.value || '').join('') : null;
  const nodes = tree.children, start = nodes.findIndex(n => label(n) === 'Code');
  if (start < 0) throw new Error(`Missing example Code view: ${source}`);
  let end = start + 1;
  while (end < nodes.length && (!label(nodes[end]) || views.includes(label(nodes[end])))) end++;
  const sections = [];
  for (const node of nodes.slice(start, end)) {
    if (views.includes(label(node))) sections.push({ label: label(node), anchor: node.data.hProperties.id, nodes: [] });
    sections.at(-1).nodes.push(node);
  }
  if (!['Code|Inspect|Doctor', 'Code|Inspect|Doctor|Report'].includes(sections.map(s => s.label).join('|'))) throw new Error(`Invalid example views: ${source}`);
  // The canonical README leads with harness examples. On the website they are
  // the second view; retain the source heading, payloads and deep-link anchor.
  const qualifyStart = nodes.findIndex(n => label(n) === 'Request and response');
  let qualifyEnd = qualifyStart + 1;
  if (qualifyStart >= 0 && qualifyStart < start) {
    while (qualifyEnd < start && !label(nodes[qualifyEnd])) qualifyEnd++;
    sections.splice(1, 0, { label: 'Qualify', anchor: nodes[qualifyStart].data.hProperties.id, nodes: nodes.slice(qualifyStart, qualifyEnd) });
  }
  reports ??= JSON.parse(readFileSync(new URL('../.pulse-content/example-reports.json', import.meta.url), 'utf8'));
  const report = reports.reports.find(r => r.source === source);
  if (sections.some(s => s.label === 'Report') !== Boolean(report)) throw new Error(`Missing or unexpected example report: ${source}`);
  const replacement = [html('<div class="pulse-example-views" data-example-views>'),
    html('<div class="pulse-example-tabs" data-example-tabs hidden aria-label="Example views" data-pagefind-ignore>' + sections.map(s => `<button type="button" data-example-tab="${s.label.toLowerCase()}" data-source-anchor="${escape(s.anchor)}" id="pulse-tab-${s.label.toLowerCase()}" data-pulse-presentation-id>${s.label}</button>`).join('') + '</div>')];
  for (const section of sections) {
    const key = section.label.toLowerCase();
    replacement.push(html(`<section class="pulse-example-panel" data-example-panel="${key}" id="pulse-view-${key}" data-pulse-presentation-id>`), ...section.nodes);
    if (key === 'report') replacement.push(html(`<div class="pulse-example-report" data-example-report data-pagefind-ignore>
<p>Interactive report captured from this example at <a href="https://github.com/pulse-compute/pulse/tree/${escape(reports.commit)}/${escape(report.project)}">source ${escape(reports.commit.slice(0, 12))}</a>${report.profile ? `, profile <code>${escape(report.profile)}</code>` : ''}. Build evidence describes this captured build, not a runtime guarantee.</p>
<p><a data-report-open href="${escape(report.path)}" target="_blank" rel="noopener">Open full report</a> · <a href="${escape(reports.provenancePath)}">Capture provenance</a></p>
<button type="button" data-report-load hidden>Load interactive report</button>
<p data-report-status role="status"></p>
<iframe data-report-frame data-src="${escape(report.path)}" title="${escape(source.split('/').slice(1, -1).join(' / '))} build report" sandbox="allow-scripts allow-downloads" hidden></iframe>
</div>`));
    replacement.push(html('</section>'));
  }
  replacement.push(html('</div>')); tree.children.splice(start, end - start, ...replacement);
  if (qualifyStart >= 0 && qualifyStart < start) tree.children.splice(qualifyStart, qualifyEnd - qualifyStart);
}
