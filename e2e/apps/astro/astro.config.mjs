import node from '@astrojs/node';
import { defineConfig } from 'astro/config';

export default defineConfig(
  process.env.SERVER ? { output: 'server', adapter: node({ mode: 'standalone' }) } : {},
);
