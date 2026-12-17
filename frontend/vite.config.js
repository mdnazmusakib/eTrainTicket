import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The browser tests use their own backend on another port.
const BACKEND_URL = process.env.BACKEND_URL ?? 'http://localhost:3000';

// The same name of the server as in vercel.json, without https://. Empty on a PC.
const { SERVER_HOST, VERCEL_GIT_COMMIT_SHA } = process.env;

/** So the deployment can see which version is online. */
const writeCommit = {
  name: 'write-commit',
  transformIndexHtml: (html) =>
    html.replace('%COMMIT%', VERCEL_GIT_COMMIT_SHA ?? 'local'),
};

export default defineConfig({
  plugins: [react(), tailwindcss(), writeCommit],
  // The address for the live seats (liveSeats.js). Empty on a PC. Online it is the
  // address of Render, because Vercel cannot pass on this line.
  define: {
    __LIVE_URL__: JSON.stringify(SERVER_HOST ? `https://${SERVER_HOST}` : ''),
  },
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
