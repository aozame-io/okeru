import react from '@vitejs/plugin-react';
import { okeru } from 'okeru/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // どのフォルダに置いても動くように
  base: './',
  plugins: [react(), okeru()],
});
