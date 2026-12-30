import { okeru } from '@okeru/pwa/vite';
import { reactRouter } from '@react-router/dev/vite';

const server = {
  visited: ['/'],
  keep: { '/*.data': 'network-first', '/__manifest': 'network-first' },
} as const;

export default {
  plugins: [reactRouter(), okeru(process.env.SHAPE === 'server' ? server : {})],
};
