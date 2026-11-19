import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `pnpm web`: dev server on :5173 (or --port), /api proxied to the API server
// (`pnpm server`, port API_PORT, default 8787). `vite build web` writes dist/web, which
// src/server/main.ts serves. Styling is Tailwind v4: tokens live in src/styles.css (@theme).
const apiPort = process.env.API_PORT ?? '8787';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { outDir: '../dist/web', emptyOutDir: true },
  server: { proxy: { '/api': `http://127.0.0.1:${apiPort}` } },
});
