import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const coreUrl = process.env.CORE_URL ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Listen on all interfaces so phones on the same Wi-Fi can open the dev server.
    host: true,
    port: 5173,
    proxy: {
      '/api': coreUrl,
      '/ws': { target: coreUrl, ws: true },
    },
  },
});
