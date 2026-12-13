import { pdfAssets } from '@sorta/ui/pdf-assets';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

// Runtime libraries are bundled, so the packaged app ships without node_modules.
export default defineConfig({
  main: { build: { externalizeDeps: false } },
  preload: {
    build: {
      externalizeDeps: false,
      // A sandboxed preload must be CommonJS.
      rollupOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } },
    },
  },
  renderer: { plugins: [react(), pdfAssets()] },
});
