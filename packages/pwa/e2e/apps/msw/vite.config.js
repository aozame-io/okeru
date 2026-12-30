import { okeru } from '@okeru/pwa/vite';
import { msw } from 'msw/vite';

// MSW のワーカーの置き方は 2 つ。`msw init` で public に置くか、プラグインに任せるか
export default {
  plugins: [okeru(), process.env.PLUGIN === undefined ? [] : msw({ mode: 'worker-only' })],
  server: { port: Number(process.env.PORT), strictPort: true },
};
