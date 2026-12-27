import { okeru } from '@okeru/pwa/vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  // どのフォルダに置いても動くように
  base: './',
  plugins: [svelte(), okeru()],
});
