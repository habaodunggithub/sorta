import { licenses } from '@sorta/ui/licenses';
import { pdfAssets } from '@sorta/ui/pdf-assets';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The Gradle build packs dist/web into the Android app's assets; the Xcode
// project copies it into the iOS app as "web".
export default defineConfig({
  base: './',
  plugins: [
    react(),
    pdfAssets(),
    licenses({
      notes: [
        'AndroidX (androidx.activity, androidx.core, androidx.webkit) and the Kotlin standard library: Apache License 2.0, the same text as PDF.js below.',
        'The iOS app uses only Apple frameworks that ship with iOS.',
      ],
    }),
  ],
  resolve: {
    // Android's web view can lag behind; pdf.js ships a build that allows for it.
    alias: [
      { find: /^pdfjs-dist$/, replacement: 'pdfjs-dist/legacy/build/pdf.mjs' },
      // The worker is imported with "?url", which a plain string alias would miss.
      {
        find: /^pdfjs-dist\/build\/(pdf\.worker\.min\.mjs.*)$/,
        replacement: 'pdfjs-dist/legacy/build/$1',
      },
    ],
  },
  build: {
    outDir: 'dist/web',
    emptyOutDir: true,
    // Android's web view, and Safari's engine on iOS 16.
    target: ['chrome111', 'safari16'],
    // Read from the APK, not downloaded: one large file is fine.
    chunkSizeWarningLimit: 2000,
  },
});
