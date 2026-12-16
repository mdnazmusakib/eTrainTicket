import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The browser tests use their own backend on another port.
const BACKEND_URL = process.env.BACKEND_URL ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The address for the live seats (liveSeats.js). Empty on a PC. Online it is the
  // address of Render, because Vercel cannot pass on this line.
  define: { __LIVE_URL__: JSON.stringify(process.env.LIVE_URL ?? '') },
  server: {
    // WHY a proxy: the browser only talks to the Vite address, and Vite passes /api
    // on to the backend. One address means the backend needs no CORS setup.
    // In production a Vercel rewrite does the same job (ARCHITECTURE.md, AD-11).
    proxy: {
      '/api': BACKEND_URL,
      // The live connection (Socket.IO). "ws" also passes on WebSockets.
      '/socket.io': { target: BACKEND_URL, ws: true },
    },
  },
});
