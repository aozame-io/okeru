import { svelte } from '@sveltejs/vite-plugin-svelte';
import { okeru } from 'okeru/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // どのフォルダに置いても動くように
  base: './',
  plugins: [svelte(), okeru()],
});
