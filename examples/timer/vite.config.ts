import { okeru } from '@okeru/pwa/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig({
  // どのフォルダに置いても動くように
  base: './',
  plugins: [vue(), okeru()],
});
