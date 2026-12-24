import { defineConfig } from 'astro/config';

export default defineConfig({
  // recipes/onigiri.html の形で書き出す。アドレスは recipes/onigiri
  build: { format: 'file' },
  // GitHub Pages のように、サイトの中のフォルダに置くとき。ふつうに / に置くなら要らない
  base: process.env.BASE ?? '/',
});
