import { webview } from '@okeru/webview/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  plugins: [react(), webview()],
});
