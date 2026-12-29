import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: {
    manifest: 'offline-assets.json',
    rollupOptions: { input: ['index.html', 'offline-reader.html'] },
    // Keep fonts independently cacheable and avoid embedding their bytes in the stylesheet.
    assetsInlineLimit: (filePath) => /\.woff2?$/.test(filePath) ? false : undefined,
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});
