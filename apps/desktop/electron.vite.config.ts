import { licenses } from '@sorta/ui/licenses';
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
  // The HEIC decoder is bundled into the main process; its license goes with the rest.
  renderer: { plugins: [react(), pdfAssets(), licenses({ also: ['libheif-js'] })] },
});
