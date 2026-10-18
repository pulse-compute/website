import { parse } from 'parse5';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';

const digest = text => createHash('sha256').update(text).digest('hex');
const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
const walk = (node, visit) => { visit(node); for (const child of node.childNodes || []) walk(child, visit); if (node.content) walk(node.content, visit); };
export function scriptKind(node) {
  const type = (attr(node, 'type') || '').trim().toLowerCase();
  if (['application/json', 'application/ld+json'].includes(type)) return 'data';
  if (['', 'module', 'text/javascript', 'application/javascript'].includes(type)) return 'executable';
  throw new Error(`Unsupported script type: ${type}`);
}
export const demoMetaPolicy = "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src data:; connect-src 'none'; font-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none';";

// Patch source ranges, not serialized DOM: inert JSON and surrounding text stay
// byte-identical. Classic scripts remain parser-blocking at their original place;
// module scripts retain type=module. Never add async/defer to a classic script.
export function externalizeHtml(html, { demo = false } = {}) {
  const assets = new Map(), edits = [];
  const document = parse(html, { sourceCodeLocationInfo: true });
  const asset = (body, extension) => {
    const path = `/_astro/inline-${digest(body)}.${extension}`;
    assets.set(path, body); return path;
  };
  walk(document, node => {
    const loc = node.sourceCodeLocation;
    if (!loc) return;
    if (node.tagName === 'script' && scriptKind(node) === 'executable' && attr(node, 'src') === undefined) {
      if (!loc.endTag) throw new Error('Unclosed executable script');
      const body = html.slice(loc.startTag.endOffset, loc.endTag.startOffset);
      if (!body.trim()) return;
      // Relocation changes these semantics. Add explicit handling before allowing
      // a future dependency to use them; current website scripts do not.
      if (/import\.meta|document\.currentScript|\b(?:import|export)\s*(?:\(|[^;\n]*?from\s*)?["']\.{1,2}\//.test(body)) throw new Error('Location-dependent inline script');
      const src = asset(body, 'js');
      edits.push([loc.startTag.endOffset - 1, loc.startTag.endOffset - 1, ` src="${src}"`]);
      edits.push([loc.startTag.endOffset, loc.endTag.startOffset, '']);
    }
    if (node.tagName === 'style') {
      if (!loc.endTag) throw new Error('Unclosed style');
      const body = html.slice(loc.startTag.endOffset, loc.endTag.startOffset);
      if (/@import\b/i.test(body)) throw new Error('Location-dependent inline stylesheet');
      for (const match of body.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)) {
        if (!/^(?:\/|data:|https?:)/i.test(match[2])) throw new Error('Location-dependent inline stylesheet');
      }
      const attributes = (node.attrs || []).map(a => {
        if (!['id', 'media', 'title', 'type'].includes(a.name)) throw new Error(`Unsupported style attribute: ${a.name}`);
        return a.name === 'type' ? '' : ` ${a.name}="${a.value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"`;
      }).join('');
      edits.push([loc.startOffset, loc.endOffset, `<link rel="stylesheet" href="${asset(body, 'css')}"${attributes}>`]);
    }
    if (demo && node.tagName === 'meta' && attr(node, 'http-equiv')?.toLowerCase() === 'content-security-policy') {
      edits.push([loc.startOffset, loc.endOffset, `<meta http-equiv="Content-Security-Policy" content="${demoMetaPolicy}">`]);
    }
  });
  for (const [start, end, value] of edits.sort((a, b) => b[0] - a[0])) html = html.slice(0, start) + value + html.slice(end);
  assertExternalHtml(html);
  return { html, assets };
}
export function assertExternalHtml(html) {
  walk(parse(html), node => {
    if (node.tagName === 'style') throw new Error('Unexpected inline style block');
    if (node.tagName === 'script' && scriptKind(node) === 'executable' && attr(node, 'src') === undefined
        && node.childNodes?.some(n => n.value?.trim())) throw new Error('Unexpected inline executable script');
    for (const a of node.attrs || []) {
      if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) throw new Error('Unexpected inline executable attribute');
    }
  });
}
export function writeAssets(root, assets) {
  for (const [path, body] of assets) {
    const target = join(root, path.slice(1)); mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, body);
  }
}
export function externalizeBuild(root) {
  const visit = directory => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) { if (/^v\d/.test(entry.name)) throw new Error('Never transform exact-version trees'); visit(path); }
      else if (entry.name.endsWith('.html')) {
        const original = readFileSync(path, 'utf8');
        // Demo URLs already identify their bytes; their canonical generator
        // externalizes before naming them. Never rewrite hashed public HTML.
        if (path.startsWith(join(root, 'demos') + '/')) { assertExternalHtml(original); continue; }
        const result = externalizeHtml(original); writeAssets(root, result.assets); writeFileSync(path, result.html);
      }
    }
  };
  visit(root);
}
