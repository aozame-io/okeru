import { okeru } from '@okeru/pwa/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';
import { nitro } from 'nitro/vite';

const { SHAPE } = process.env;
const shapes = {
  spa: { spa: { enabled: true } },
  static: { prerender: { enabled: true } },
};

const server = { visited: ['/'], keep: { '/_serverFn/*': 'network-first' } } as const;

export default {
  plugins: [
    tanstackStart(shapes[SHAPE as keyof typeof shapes] ?? {}),
    ...(SHAPE === 'nitro' ? [nitro()] : []),
    react(),
    okeru(SHAPE === 'spa' || SHAPE === 'static' ? {} : server),
  ],
};
