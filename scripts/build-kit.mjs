// Builds the UI kit into the single script the design system's previews load.
import { build } from 'vite';

await build({
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  build: {
    outDir: 'design/components',
    emptyOutDir: false,
    minify: false,
    lib: { entry: 'src/ui/kit/kit.ts', name: 'ChristmasCougar', formats: ['iife'], fileName: () => 'bundle.js' },
  },
});
