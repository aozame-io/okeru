import { okeru } from '@okeru/okeru/vite';

export default {
  worker: { format: 'es' },
  plugins: [okeru({ needs: ['/*.wasm'] })],
};
