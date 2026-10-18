import { parse, serialize } from 'parse5';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { files, json } from './artifact.mjs';

// Build-time only. Delivery consumes these sealed bytes without dependencies or
// rendering. Change URL attributes and executable asset URLs, never code samples.
export function snapshotHtml(html, tag) {
  const document = parse(html);
  const url = value => value.replace(/^(https:\/\/pulsecompute\.io)?\/latest\//, `/${tag}/`)
    .replace(/^\/(?:_astro|pagefind)\//, match => `/${tag}${match}`)
    .replace(/^\/favicon\.svg$/, `/${tag}/favicon.svg`);
  const visit = node => {
    for (const attr of node.attrs || []) {
      if (['href', 'src', 'action', 'poster'].includes(attr.name)) attr.value = url(attr.value);
      if (attr.name === 'srcset') attr.value = attr.value.split(',').map(part => part.replace(/\S+/, url)).join(',');
      if (node.tagName === 'meta' && attr.name === 'content' && node.attrs.some(a => a.name === 'http-equiv' && a.value.toLowerCase() === 'refresh')) attr.value = attr.value.replace(/url=(.*)/i, (_, target) => `url=${url(target)}`);
    }
    if (node.tagName === 'script' || node.tagName === 'style') {
      for (const child of node.childNodes || []) if (child.nodeName === '#text') child.value = snapshotAsset(child.value, tag);
    }
    if (node.tagName === 'summary' && node.parentNode?.attrs?.some(a => a.name === 'class' && a.value === 'pulse-versions')) {
      for (const child of node.childNodes || []) if (child.nodeName === '#text') child.value = child.value.replace(' · latest', ' · exact release');
    }
    for (const child of node.childNodes || []) visit(child);
  };
  visit(document); return serialize(document);
}
export const snapshotAsset = (text, tag) => text.replace(/(["'`(])\/(pagefind|_astro)\//g, `$1/${tag}/$2/`).replace(/(["'`])\/latest\//g, `$1/${tag}/`);
export function buildExactSnapshot({ root, output, tag, releaseBytes, websiteCommit, sourceCommit }) {
  const put = (path, body) => { mkdirSync(dirname(join(output, tag, path)), { recursive: true }); writeFileSync(join(output, tag, path), body); };
  for (const path of files(join(root, 'dist'))) {
    const target = path.startsWith('latest/') ? path.slice(7) : path.startsWith('_astro/') || path === 'favicon.svg' ? path : null;
    if (!target) continue;
    const body = readFileSync(join(root, 'dist', path));
    put(target, path.endsWith('.html') ? snapshotHtml(body.toString(), tag) : /\.(js|css)$/.test(path) ? snapshotAsset(body.toString(), tag) : body);
  }
  put('release-manifest.json', releaseBytes);
  put('site-version-manifest.json', json({ schemaVersion: 'pulse.website-exact-site.v1', releaseVersion: tag.slice(1), sourceCommit, websiteCommit }));
  // Index only this snapshot; its URLs and search data remain version-local.
  execFileSync(join(root, 'node_modules/.bin/pagefind'), ['--site', output, '--output-path', join(output, tag, 'pagefind')], { stdio: 'inherit' });
  verifySnapshotLinks(output, tag);
}

export function verifySnapshotLinks(output, tag) {
  const inventory = new Set(files(output));
  for (const path of inventory) {
    if (!path.endsWith('.html')) continue;
    const document = parse(readFileSync(join(output, path), 'utf8'));
    const visit = node => {
      for (const attr of node.attrs || []) {
        if (!['href', 'src'].includes(attr.name) || !attr.value || /^(?:https?:|mailto:|data:)/.test(attr.value)) continue;
        const url = new URL(attr.value, `https://snapshot.invalid/${path}`);
        if (url.origin !== 'https://snapshot.invalid') continue;
        if (/^\/(latest|pagefind|_astro)\//.test(url.pathname) || url.pathname === '/favicon.svg') throw new Error(`Mutable snapshot dependency: ${path} -> ${attr.value}`);
        if (!url.pathname.startsWith(`/${tag}/`)) continue;
        const target = decodeURIComponent(url.pathname.slice(1)) + (url.pathname.endsWith('/') ? 'index.html' : '');
        if (!inventory.has(target)) throw new Error(`Missing snapshot dependency: ${path} -> ${attr.value}`);
      }
      for (const child of node.childNodes || []) visit(child);
    };
    visit(document);
  }
}
