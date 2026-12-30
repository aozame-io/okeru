import { okeru } from '@okeru/pwa/vite';
import { webview } from '@okeru/webview/vite';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [okeru(), webview()] });
