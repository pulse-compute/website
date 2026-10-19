import { examplePresentation } from './example-presentation.mjs';
import { referencePresentation } from './reference-presentation.mjs';
import { readFileSync } from 'node:fs';
import { createLinkResolver } from './source-links.mjs';
import { retiredSections } from './retired-anchors.mjs';

// Preserve the old renderer's IDs, including its punctuation/space rules and
// explicit-anchor override. Markdown structure stays with Astro's parser.
function stripMarkdown(value) {
  return value.replace(/<[^>]+>/g, ' ').replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[`*_~>#|]/g, ' ').replace(/\s+/g, ' ').trim();
}
function slug(value) {
  return stripMarkdown(value).toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-').replace(/-+/g, '-') || 'section';
}
function walk(node, callback) {
  if (node.type === 'html' && /<script\b|\son[a-z]+\s*=|javascript:/i.test(node.value)) throw new Error('Executable imported HTML rejected');
  callback(node);
  node.children?.forEach((child) => walk(child, callback));
}
export default function remarkPulse(options = {}) {
  const resolveLink = createLinkResolver(options.receipt || JSON.parse(readFileSync(new URL('../.pulse-content/import-manifest.json', import.meta.url), 'utf8')));
  return (tree, file) => {
    const source = file.data.astro?.frontmatter?.pulseSource;
    const used = new Set();
    const counts = new Map();
    let firstHeading = true;
    const nodes = tree.children;
    for (let index = 0; index < nodes.length; index++) {
      const node = nodes[index];
      let explicit;
      const html = node.type === 'html' ? node.value :
        node.type === 'paragraph' && node.children.every((child) => child.type === 'html')
          ? node.children.map((child) => child.value).join('') : '';
      if (html) {
        const anchor = /^\s*<a\s+(?:id|name)=["']([^"']+)["'][^>]*><\/a>\s*$/.exec(html);
        if (anchor) {
          explicit = anchor[1];
          if (used.has(explicit)) throw new Error(`Duplicate explicit anchor: ${explicit}`);
          if (nodes[index + 1]?.type === 'heading') {
            nodes[index + 1].data = { ...nodes[index + 1].data, pulseAnchor: explicit };
            nodes[index] = { type: 'html', value: '' };
          } else {
            used.add(explicit);
            nodes[index] = { type: 'html', value: `<a id="${explicit}"></a>` };
          }
        }
      }
      if (node.type !== 'heading') continue;
      const raw = String(file).slice(node.position.start.offset, node.position.end.offset).replace(/^#{1,6}\s+/, '').replace(/\s*#*\s*$/, '');
      const base = slug(raw);
      let count = counts.get(base) || 0;
      let id = node.data?.pulseAnchor;
      if (!id) {
        id = count ? `${base}-${count}` : base;
        while (used.has(id)) { count++; id = `${base}-${count}`; }
        counts.set(base, count + 1);
      }
      if (used.has(id)) throw new Error(`Duplicate heading anchor: ${id}`);
      used.add(id);
      node.data = { ...node.data, hProperties: { ...node.data?.hProperties, id } };
      // Starlight owns the visible page title; retain the source h1's link target.
      if (firstHeading && node.depth === 1) nodes[index] = { type: 'html', value: `<a id="${id}"></a>` };
      firstHeading = false;
    }
    walk(tree, (node) => {
      if (node.type === 'link' || node.type === 'image' || node.type === 'definition') {
        node.url = resolveLink(node.url, source);
      }
    });
    // Only the new canonical package chooser opts into this responsive layout.
    if (source === 'docs/packages/README.md') for (const node of tree.children) {
      if (node.type === 'table' && node.children[0].children.map(cell => cell.children.map(part => part.value || '').join('')).join('|') === 'Package|Purpose|When to use') {
        node.data = { ...node.data, hProperties: { ...node.data?.hProperties, className: ['pulse-package-index'] } };
      }
    }
    if (options.referenceLayout !== false) referencePresentation(tree, source);
    if (options.referenceLayout !== false && options.exampleLayout !== false) examplePresentation(tree, source, String(file));
    const retired = options.includeRetirements === false ? '' : retiredSections(source, used);
    if (retired) tree.children.push({ type: 'html', value: retired });
  };
}
