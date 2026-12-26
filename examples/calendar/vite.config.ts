import { okeru } from '@okeru/pwa/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // どのフォルダに置いても動くように
  base: './',
  // Preact で画面を書く
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  plugins: [okeru()],
});
