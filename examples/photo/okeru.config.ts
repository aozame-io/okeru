import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  wasm: ['ui'],
  webview: {
    page: 'dist',
    id: 'io.github.aozame-io.okeru.photo',
  },
});
