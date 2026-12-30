import { webview } from '@okeru/webview/vite';
import { defineConfig } from 'vite';

import { rust } from './rust.ts';

export default defineConfig({ base: './', plugins: [rust('ui'), webview()] });
