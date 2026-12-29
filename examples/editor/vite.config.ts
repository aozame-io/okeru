import { webview } from '@okeru/webview/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `bun run app` のときだけ、アプリも作る。ふだんの `build` は、ブラウザで見る画面だけ
export default defineConfig(({ mode }) => ({
  base: './',
  worker: { format: 'es' },
  plugins: [react(), mode === 'app' && webview()],
}));
