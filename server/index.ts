import { serve } from './serve';

const running = await serve({
  port: Number(process.env.PORT ?? 8080),
  host: process.env.HOST ?? '0.0.0.0',
  root: process.env.ROOT ?? 'dist',
  publicUrl: process.env.PUBLIC_URL,
});
console.log(`\nThe Christmas Cougar is hosting.\n  On this machine:  http://localhost:${running.port}\n  On your network:  ${running.address}\n`);
