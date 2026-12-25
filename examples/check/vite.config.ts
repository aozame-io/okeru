import { okeru } from '@okeru/okeru/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // どのフォルダに置いても動くように
  base: './',
  // hono/jsx で画面を書く
  oxc: { jsx: { runtime: 'automatic', importSource: 'hono/jsx/dom' } },
  // 画面に「いつの版か」を出すため。更新の確認に使う
  define: { __BUILT__: JSON.stringify(new Date().toISOString()) },
  plugins: [okeru()],
});
