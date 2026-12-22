/** The project's Vite dev server, plus a place for the tools to save what they make. */
import { createWriteStream, mkdirSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { createServer } from 'vite';

export const ROOT = resolve(import.meta.dirname, '../..');
export const CACHE = join(ROOT, 'trailer/cache');

export async function serve() {
  const uploads = {
    name: 'trailer-uploads',
    configureServer(server) {
      server.middlewares.use('/__save', (req, res) => {
        const name = new URL(req.url, 'http://local').searchParams.get('path') ?? '';
        const file = resolve(CACHE, name);
        if (req.method !== 'POST' || !file.startsWith(CACHE + sep)) return res.writeHead(400).end();
        mkdirSync(dirname(file), { recursive: true });
        req.pipe(createWriteStream(file)).on('finish', () => res.end('ok'));
      });
    },
  };
  const server = await createServer({
    root: ROOT, logLevel: 'error', plugins: [uploads],
    server: { host: '127.0.0.1', port: 5199, strictPort: false, hmr: false, watch: null },
  });
  await server.listen();
  const url = server.resolvedUrls.local[0].replace(/\/$/, '');
  return { url, close: () => server.close() };
}
