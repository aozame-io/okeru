import { okeru } from '@okeru/pwa/vite';
import { VitePWA } from 'vite-plugin-pwa';

const { OLD, WORKER: worker } = process.env;
const manifest = { name: 'Test' };
export default {
  define: { OLD: JSON.stringify(OLD ?? ''), WORKER: JSON.stringify(worker ?? 'sw.js') },
  plugins: [
    OLD
      ? VitePWA({
          registerType: 'autoUpdate',
          filename: worker ?? 'sw.js',
          manifest,
          workbox: {
            runtimeCaching: [
              { urlPattern: /\/api\//, handler: 'NetworkFirst', options: { cacheName: 'apis' } },
            ],
          },
        })
      : okeru({ manifest, ...(worker === undefined ? {} : { worker }) }),
  ],
};
