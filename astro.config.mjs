import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { unified } from '@astrojs/markdown-remark';
import remarkPulse from './scripts/remark-pulse.mjs';

const imported = JSON.parse(readFileSync(new URL('./.pulse-content/import-manifest.json', import.meta.url), 'utf8'));
const prefix = `/${imported.prefix}/`;
const aliases = { name: 'pulse-source-aliases', hooks: { 'astro:config:setup': ({ injectRoute }) => {
  for (const route of Object.keys(imported.routeAliases)) injectRoute({
    pattern: prefix + route, entrypoint: fileURLToPath(new URL('./src/components/RouteAlias.astro', import.meta.url)),
  });
} } };

export default defineConfig({
  output: 'static',
  cacheDir: './.astro/cache/',
  trailingSlash: 'always',
  // This bounded artifact is a preview, not a production/sitemap release.
  integrations: [aliases, starlight({
    title: 'Pulse',
    description: 'Pulse documentation — WEB-02 source import',
    defaultLocale: 'root',
    locales: { root: { label: 'English', lang: 'en' } },
    disable404Route: false,
    pagefind: false,
    // Preserve literal diff prefixes in source code and copy text.
    expressiveCode: { textMarkers: false },
    head: [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' } }],
    editLink: { baseUrl: 'https://github.com/pulse-compute/pulse/' },
    customCss: ['./src/styles/docs.css'],
    sidebar: [
      { label: 'Overview', link: prefix },
      { label: 'Get started', link: prefix + 'getting-started/' },
      { label: 'CLI reference', link: prefix + 'reference/cli/' },
      { label: 'API', link: prefix + 'api/' },
      { label: 'Hello JSON example', link: prefix + 'examples/01-hello-json/' },
      { label: 'Rendering fixture', link: '/proof/markdown/' },
    ],
  })],
  markdown: { processor: unified({ smartypants: false, remarkPlugins: [remarkPulse] }) },
});
