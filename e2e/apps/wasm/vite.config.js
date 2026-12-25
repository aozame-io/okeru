import { okeru } from 'okeru/vite';

export default {
  worker: { format: 'es' },
  plugins: [okeru({ needs: ['/*.wasm'] })],
};
