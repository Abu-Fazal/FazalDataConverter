import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
  ssr: {
    // motion's framer-motion dependency is hoisted to the monorepo root, where
    // Node cannot resolve react during prerender, and the stale framer-motion@12
    // copy nests motion-dom@12 under frontend/. Bundle the matching v14 graph.
    noExternal: ['motion', 'framer-motion', 'motion-dom', 'motion-utils'],
  },
});
