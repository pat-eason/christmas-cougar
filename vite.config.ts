import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    // While developing, matches are served by `npm run server` alongside.
    proxy: { '/ws': { target: 'ws://localhost:8080', ws: true } },
  },
});
