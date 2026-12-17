import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, host: '127.0.0.1' },
  build: {
    // maxGraph is one large library; keep it in its own long-cached chunk.
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: { manualChunks: { maxgraph: ['@maxgraph/core'], react: ['react', 'react-dom'] } },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
  },
});
