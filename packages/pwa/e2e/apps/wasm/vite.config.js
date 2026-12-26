import { okeru } from '@okeru/pwa/vite';

export default {
  worker: { format: 'es' },
  plugins: [okeru({ needs: ['/*.wasm'] })],
};
