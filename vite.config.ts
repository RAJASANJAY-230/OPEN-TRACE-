import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // viem is deliberately lazy (see src/lib/evm.ts), so the remaining large
    // chunk is the graph + router runtime. Splitting the vendor code keeps the
    // app chunk cacheable across releases.
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // Vite 8 uses rolldown, which takes a function rather than a map.
        manualChunks(id: string) {
          if (id.includes('@xyflow') || id.includes('@dagrejs')) return 'flow';
          if (id.includes('react-router')) return 'router';
          return undefined;
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
  },
});
