import vue from '@vitejs/plugin-vue';
import { okeru } from 'okeru/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // どのフォルダに置いても動くように
  base: './',
  plugins: [vue(), okeru()],
});
