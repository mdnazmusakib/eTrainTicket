import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // WHY a proxy: the browser only talks to the Vite address, and Vite passes /api
    // on to the backend. One address means the backend needs no CORS setup.
    // In production a Vercel rewrite does the same job (ARCHITECTURE.md, AD-11).
    proxy: { '/api': 'http://localhost:3000' },
  },
});
