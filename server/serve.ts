/** One small web server: the built game over HTTP and matches over a WebSocket. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { WebSocketServer } from 'ws';
import { Hub, type Peer } from '../src/net/room';
import { DT } from '../src/sim/config';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
};

export interface Options {
  port: number;
  host: string;
  /** Folder holding the built game. */
  root: string;
  /** Public game URL when served behind a reverse proxy. */
  publicUrl?: string;
}

export interface Running {
  port: number;
  address: string;
  close(): void;
}

/** The first address other machines on the same network can reach. */
function lanAddress(host: string): string {
  if (host !== '0.0.0.0') return host;
  const all = Object.values(networkInterfaces()).flat();
  return all.find((n) => n && n.family === 'IPv4' && !n.internal)?.address ?? 'localhost';
}

export function serve({ port, host, root, publicUrl }: Options): Promise<Running> {
  const base = resolve(root);
  const http = createServer((request, response) => {
    void (async () => {
      try {
        const path = decodeURIComponent((request.url ?? '/').split('?')[0]);
        const file = resolve(join(base, path.endsWith('/') ? `${path}index.html` : path));
        // Nothing outside the built game is ever served.
        if (!file.startsWith(base + sep)) throw new Error('outside');
        const body = await readFile(file);
        response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
        response.end(body);
      } catch {
        response.writeHead(404, { 'content-type': 'text/plain' });
        response.end('Not found. Has the game been built? Run `npm run build`.');
      }
    })();
  });

  return new Promise((ready, failed) => {
    http.once('error', failed);
    http.listen(port, host, () => {
      const bound = http.address();
      const actual = typeof bound === 'object' && bound ? bound.port : port;
      const address = publicUrl ?? `http://${lanAddress(host)}:${actual}`;
      const hub = new Hub(address);
      const sockets = new WebSocketServer({
        server: http, path: '/ws', maxPayload: 4096,
        // Browsers say which page is calling; only our own may join.
        verifyClient: ({ origin, req }) => !origin || URL.parse(origin)?.host === req.headers.host,
      });
      sockets.on('connection', (socket) => {
        const peer: Peer = {
          send: (message) => {
            // Drop snapshots for a connection that has fallen far behind.
            if (socket.readyState === 1 && socket.bufferedAmount < 1_000_000) socket.send(JSON.stringify(message));
          },
        };
        socket.on('message', (data) => {
          try {
            hub.receive(peer, JSON.parse(String(data)));
          } catch (error) {
            console.error('Bad message', error);
          }
        });
        socket.on('close', () => hub.drop(peer));
        socket.on('error', () => socket.close());
      });

      // Timers are coarse, so catch up in whole simulation ticks.
      let last = performance.now();
      let owed = 0;
      const timer = setInterval(() => {
        const now = performance.now();
        owed = Math.min(owed + (now - last) / 1000, 0.25);
        last = now;
        for (; owed >= DT; owed -= DT) hub.tick();
      }, 8);

      ready({
        port: actual,
        address,
        close: () => {
          clearInterval(timer);
          for (const socket of sockets.clients) socket.terminate();
          sockets.close();
          http.close();
        },
      });
    });
  });
}
