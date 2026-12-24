import { okeru } from 'okeru/vite';
const f = process.env.APP;
const extra =
  f === 'vue'
    ? (await import('@vitejs/plugin-vue')).default()
    : f === 'svelte'
      ? (await import('@sveltejs/vite-plugin-svelte')).svelte()
      : f === 'react'
        ? (await import('@vitejs/plugin-react')).default()
        : [];
export default {
  root: f,
  base: process.env.BASE,
  plugins: [extra, okeru({ offline: 'index.html' })],
};
