import { countLines } from '@okeru/wasm/lines';

addEventListener('message', ({ data }: MessageEvent<string>) => {
  postMessage(countLines(data));
});
