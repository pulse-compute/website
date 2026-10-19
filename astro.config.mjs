import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { unified } from '@astrojs/markdown-remark';
import remarkPulse from './scripts/remark-pulse.mjs';
import { docsNavigation } from './scripts/docs-navigation.mjs';
import { validateVersionLinks } from './scripts/version-links.mjs';

const imported = JSON.parse(readFileSync(new URL('./.pulse-content/import-manifest.json', import.meta.url), 'utf8'));
const production = process.env.PULSE_SITE_PRODUCTION === '1';
if (production && imported.mode !== 'published') throw new Error('Production rendering requires published source');
const prefix = `/${imported.prefix}/`;
validateVersionLinks(JSON.parse(readFileSync(new URL('./src/data/version-links.json', import.meta.url), 'utf8')),
  JSON.parse(readFileSync(new URL('./source-lock.json', import.meta.url), 'utf8')), imported.versionCatalog);
if (imported.mode === 'published' && !imported.versionCatalog) throw new Error('Published source version catalog is required');
const aliases = { name: 'pulse-source-aliases', hooks: { 'astro:config:setup': ({ injectRoute }) => {
  for (const route of Object.keys(imported.routeAliases)) injectRoute({
    pattern: prefix + route, entrypoint: fileURLToPath(new URL('./src/components/RouteAlias.astro', import.meta.url)),
  });
} } };

export default defineConfig({
  output: 'static',
  build: { inlineStylesheets: 'never' },
  vite: { build: { assetsInlineLimit: 0 } },
  cacheDir: './.astro/cache/',
  trailingSlash: 'always',
  // This bounded artifact is a preview, not a production/sitemap release.
  integrations: [aliases, starlight({
    title: 'Pulse',
    description: 'Pulse documentation — explicit targets, inspectable behavior',
    defaultLocale: 'root',
    locales: { root: { label: 'English', lang: 'en' } },
    disable404Route: false,
    pagefind: true,
    // Preserve literal diff prefixes in source code and copy text.
    expressiveCode: { textMarkers: false },
    head: production ? [] : [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' } }],
    editLink: { baseUrl: 'https://github.com/pulse-compute/pulse/' },
    customCss: ['./src/styles/docs.css'],
    social: [{ icon: 'github', label: 'Pulse on GitHub', href: 'https://github.com/pulse-compute/pulse' }],
    components: { PageTitle: './src/components/DocsPageTitle.astro', TwoColumnContent: './src/components/DocsTwoColumnContent.astro' },
    sidebar: docsNavigation(imported),
  })],
  markdown: { processor: unified({ smartypants: false, remarkPlugins: [remarkPulse] }) },
});
