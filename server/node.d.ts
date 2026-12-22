/**
 * Just the parts of Node and `ws` the server uses. Swap for `@types/node` and
 * `@types/ws` if the server grows.
 */
declare const process: { env: Record<string, string | undefined> };

declare module 'node:http' {
  interface Request {
    url?: string;
  }
  interface Response {
    writeHead(status: number, headers: Record<string, string>): void;
    end(body?: string | Uint8Array): void;
  }
  export interface Server {
    once(event: 'error', listener: (error: Error) => void): void;
    listen(port: number, host: string, listening: () => void): void;
    address(): { port: number } | string | null;
    close(): void;
  }
  export function createServer(handler: (request: Request, response: Response) => void): Server;
}

declare module 'node:fs/promises' {
  export function readFile(path: string): Promise<Uint8Array>;
}

declare module 'node:os' {
  export function networkInterfaces(): Record<string, { family: string; internal: boolean; address: string }[] | undefined>;
}

declare module 'node:path' {
  export const sep: string;
  export function extname(path: string): string;
  export function join(...parts: string[]): string;
  export function resolve(...parts: string[]): string;
}

declare module 'ws' {
  export interface Socket {
    readyState: number;
    bufferedAmount: number;
    send(data: string): void;
    close(): void;
    terminate(): void;
    on(event: 'message', listener: (data: unknown) => void): void;
    on(event: 'close' | 'error', listener: () => void): void;
  }
  export class WebSocketServer {
    constructor(options: {
      server: import('node:http').Server;
      path: string;
      maxPayload: number;
      verifyClient(info: { origin?: string; req: { headers: { host?: string } } }): boolean;
    });
    clients: Set<Socket>;
    on(event: 'connection', listener: (socket: Socket) => void): void;
    close(): void;
  }
}
