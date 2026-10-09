import { readFileSync } from 'node:fs';
import path from 'node:path';

const lock = JSON.parse(readFileSync(new URL('../source-lock.json', import.meta.url), 'utf8'));
const fixture = JSON.parse(readFileSync(new URL('../tests/fixtures/beta7.json', import.meta.url), 'utf8'));
const selected = new Map(fixture.pages.map((page) => [page.source, `/latest/${page.route}`]));
const exact = `https://pulsecompute.io/${lock.tag}/`;
const repository = `https://github.com/${lock.repository}/blob/${lock.commit}/`;

// Bounded legacy route adapter. WEB-02 replaces this with the Pulse data contract.
export function resolveProofLink(url, source) {
  if (!source || url.startsWith('#') || /^(?:mailto:|tel:|data:)/i.test(url)) return url;
  if (/^https?:\/\//i.test(url)) {
    const target = new URL(url);
    if (target.origin !== 'https://pulsecompute.io') return url;
    const prefix = ['/latest/', `/${lock.tag}/`].find((value) => target.pathname.startsWith(value));
    if (!prefix) return url;
    const route = target.pathname.slice(prefix.length);
    const page = fixture.pages.find((value) => value.route === route);
    return (page ? `/latest/${route}` : exact + route) + target.search + target.hash;
  }
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/|\/)/i.test(url)) return url;
  const [, rawPath, suffix] = /^([^?#]*)(.*)$/.exec(url);
  const target = path.posix.normalize(path.posix.join(path.posix.dirname(source), decodeURI(rawPath)));
  if (target.startsWith('../')) throw new Error(`Link escapes source checkout: ${url}`);
  if (selected.has(target)) return selected.get(target) + suffix;
  if (target === 'examples/README.md') return exact + 'examples/' + suffix;
  if (target === 'README.md') return exact + 'project/' + suffix;
  if (target === 'CHANGELOG.md') return exact + 'changelog/' + suffix;
  if (target.startsWith('docs/') && !/^docs\/(?:internal|architecture\/decisions)\//.test(target) && !target.endsWith('AGENTS.md')) {
    let route = target.slice(5);
    if (route.endsWith('.md')) route = route.replace(/(?:\/)?README\.md$|\.md$/, '') + '/';
    return exact + route + suffix;
  }
  if (/^examples\/[^/]+\/README\.md$/.test(target)) return exact + target.replace(/README\.md$/, '') + suffix;
  return repository + target + suffix;
}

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
  callback(node);
  node.children?.forEach((child) => walk(child, callback));
}
export default function remarkPulse() {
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
        node.url = resolveProofLink(node.url, source);
      }
    });
  };
}
