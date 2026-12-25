import { okeru } from '@okeru/okeru/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // どのフォルダに置いても動くように
  base: './',
  plugins: [react(), okeru()],
});
