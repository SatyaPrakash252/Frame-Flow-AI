import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import vercel from '@astrojs/vercel';

const isE2E = process.env.E2E === '1';

export default defineConfig({
  output: 'server',
  adapter: isE2E
    ? node({ mode: 'standalone' })
    : vercel({
        staticHeaders: true,
        maxDuration: 45,
      }),
  build: {
    inlineStylesheets: 'never',
  },
  vite: {
    build: {
      assetsInlineLimit: 0,
    },
  },
  markdown: {
    syntaxHighlight: false,
  },
  security: {
    csp: true,
  },
});
