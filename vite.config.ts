import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

const sha = (process.env.GITHUB_SHA ?? '').slice(0, 7);
const date = new Date().toISOString().slice(0, 10);

export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
  define: {
    __APP_VERSION__: JSON.stringify(`v${pkg.version} · ${date}${sha ? ` · ${sha}` : ''}`),
  },
});
