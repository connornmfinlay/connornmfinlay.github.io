import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const BASE = (process.env.BASE_PATH || '') + '/';

// In dev, Vite's SPA fallback answers /demos/<app>/... with the portfolio's own index.html.
// Serve each app's own index.html instead, like GitHub Pages does (paths stay the same in the URL).
const demoIndex = (): Plugin => {
  const handler = (req: any, _res: any, next: () => void) => {
    const m = (req.url || '').split('?')[0].match(/^\/demos\/([\w-]+)(\/[^.]*)?$/);
    if (m && existsSync(`public/demos/${m[1]}/index.html`)) req.url = `/demos/${m[1]}/index.html`;
    next();
  };
  return {
    name: 'demo-index',
    configureServer: (s) => { s.middlewares.use(handler); },
    configurePreviewServer: (s) => { s.middlewares.use(handler); },
  };
};

export default defineConfig({
  base: BASE,
  plugins: [demoIndex()],
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        home: resolve(__dirname, 'index.html'),
        projects: resolve(__dirname, 'projects/index.html'),
        about: resolve(__dirname, 'about/index.html'),
        agentwatch: resolve(__dirname, 'agentwatch/index.html'),
      },
    },
  },
});
