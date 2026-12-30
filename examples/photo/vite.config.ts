import { webview } from '@okeru/webview/vite';
import { defineConfig } from 'vite';

export default defineConfig({ base: './', plugins: [webview()] });
