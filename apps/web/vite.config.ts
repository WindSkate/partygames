import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const coreUrl = process.env.CORE_URL ?? 'http://localhost:3000';
const s3Url = process.env.S3_ENDPOINT ?? 'http://localhost:8333';
const mediaBucket = process.env.S3_BUCKET ?? 'media';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Listen on all interfaces so phones on the same Wi-Fi can open the dev server.
    host: true,
    port: 5173,
    proxy: {
      '/api': coreUrl,
      '/ws': { target: coreUrl, ws: true },
      // Uploaded media, read straight from the bucket like Caddy does in production.
      '/media': {
        target: s3Url,
        rewrite: (path) => `/${mediaBucket}${path.slice('/media'.length)}`,
      },
    },
  },
});
