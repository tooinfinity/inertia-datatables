import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import codspeedPlugin from '@codspeed/vitest-plugin';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  plugins: [react(), codspeedPlugin()],
  resolve: {
    alias: {
      '@/components/ui': path.resolve(__dirname, './registry/data-table/components/ui'),
      '@/components/data-table/contracts': path.resolve(__dirname, './packages/core/src/contracts.ts'),
      '@ui/': path.resolve(__dirname, './registry/data-table/components/ui/'),
    },
    extensions: ['.ts', '.tsx', '.d.ts', '.js', '.jsx'],
  },
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./vitest.setup.tsx'],
    include: ['packages/react/src/**/*.test.{ts,tsx}'],
    benchmark: {
      include: ['benchmarks/frontend/**/*.bench.{ts,tsx}'],
    },
  },
});