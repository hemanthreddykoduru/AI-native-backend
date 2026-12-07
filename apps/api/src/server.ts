import { serve } from '@hono/node-server';
import { loadEnv } from '@repo/config';
import { createApp } from './app.js';

const env = loadEnv();
const app = createApp();

serve({
  fetch: app.fetch,
  port: env.PORT,
});
