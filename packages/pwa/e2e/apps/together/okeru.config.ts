import { defineConfig } from '@okeru/pwa/config';

export default defineConfig({
  pwa: { manifest: { name: 'Notes', background_color: '#0a7b5c' } },
  webview: { id: 'io.example.notes' },
  mobile: { id: 'io.example.notes', page: 'dist' },
});
