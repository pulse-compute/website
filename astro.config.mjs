import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { unified } from '@astrojs/markdown-remark';
import remarkPulse from './scripts/remark-pulse.mjs';

export default defineConfig({
  output: 'static',
  cacheDir: './.astro/cache/',
  trailingSlash: 'always',
  // This bounded artifact is a preview, not a production/sitemap release.
  integrations: [starlight({
    title: 'Pulse',
    description: 'Pulse documentation — WEB-01 rendering proof',
    defaultLocale: 'root',
    locales: { root: { label: 'English', lang: 'en' } },
    disable404Route: false,
    pagefind: false,
    head: [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' } }],
    editLink: { baseUrl: 'https://github.com/pulse-compute/pulse/' },
    customCss: ['./src/styles/docs.css'],
    sidebar: [
      { label: 'Overview', link: '/latest/' },
      { label: 'Get started', link: '/latest/getting-started/' },
      { label: 'CLI reference', link: '/latest/reference/cli/' },
      { label: 'API', link: '/latest/api/' },
      { label: 'Hello JSON example', link: '/latest/examples/01-hello-json/' },
      { label: 'Rendering fixture', link: '/proof/markdown/' },
    ],
  })],
  markdown: { processor: unified({ smartypants: false, remarkPlugins: [remarkPulse] }) },
});
