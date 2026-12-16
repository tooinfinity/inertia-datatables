import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@/components/ui/dropdown-menu': path.resolve(__dirname, './packages/react/src/data-table/npm-dropdown-menu.tsx'),
      '@/components/ui': path.resolve(__dirname, './registry/data-table/components/ui'),
      '@/components/data-table/contracts': path.resolve(__dirname, './packages/core/src/contracts.ts'),
      '@ui': path.resolve(__dirname, './registry/data-table/components/ui'),
    },
  },
  build: {
    lib: {
      entry: path.resolve(__dirname, 'packages/react/src/data-table/index.ts'),
      name: 'DataTable',
      fileName: 'index',
      formats: ['es'],
    },
    rollupOptions: {
      external: [
        /^react(?:\/.*)?$/,
        'react-dom',
        '@inertiajs/react',
        '@tanstack/react-table',
        '@radix-ui/react-dropdown-menu',
      ],
      output: {
        globals: {
          react: 'React',
          'react-dom': 'ReactDOM',
          '@inertiajs/react': 'InertiaReact',
          '@tanstack/react-table': 'TanStackReactTable',
          '@radix-ui/react-dropdown-menu': 'RadixDropdownMenu',
        },
      },
    },
  },
});
