import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Only in builds: the dev server needs inline scripts for hot reload.
const csp = {
  name: 'csp',
  apply: 'build' as const,
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'",
      },
      injectTo: 'head-prepend' as const,
    },
  ],
};

export default defineConfig({
  base: './',
  plugins: [react(), csp],
  server: { port: 5173, strictPort: true },
  preview: { port: 5173, strictPort: true },
});
