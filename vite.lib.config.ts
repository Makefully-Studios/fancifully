import { defineConfig } from 'vite';
import path from 'node:path';

export default defineConfig({
  build: {
    lib: {
      entry: path.resolve('src/index.ts'),
      formats: ['es'],
      fileName: () => 'fancifully.js',
    },
    cssCodeSplit: false,
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      external: ['springroll'],
      output: {
        exports: 'named',
        assetFileNames: 'fancifully.css',
      },
    },
  },
});
