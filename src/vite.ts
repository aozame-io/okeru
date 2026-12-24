/** The Vite plugin. It only calls finish() when the build is done, and clears old workers while developing. */
import { resolve } from 'node:path';

import { cleanupSource } from './cleanup';
import { finish, type FinishOptions } from './finish';

/** The part of Vite's plugin this uses, written here so that Vite is not a dependency. */
export type VitePlugin = {
  name: string;
  enforce: 'post';
  configResolved: (config: {
    root: string;
    base: string;
    build: { outDir: string; ssr: unknown };
  }) => void;
  configureServer: (server: {
    middlewares: {
      use: (
        handle: (
          request: { url?: string },
          response: {
            setHeader: (name: string, value: string) => void;
            end: (body: string) => void;
          },
          next: () => void,
        ) => void,
      ) => void;
    };
  }) => void;
  closeBundle: { order: 'post'; sequential: true; handler: () => Promise<void> };
};

export function okeru(options: FinishOptions = {}): VitePlugin {
  let folder = '';
  let base = '/';
  let server = false;
  return {
    name: 'okeru',
    enforce: 'post',
    configResolved(config) {
      folder = resolve(config.root, config.build.outDir);
      ({ base } = config);
      server = Boolean(config.build.ssr);
    },
    configureServer({ middlewares }) {
      middlewares.use((request, response, next) => {
        if (request.url?.split('?')[0] !== `${base}${options.worker ?? 'sw.js'}`) {
          next();
          return;
        }
        response.setHeader('content-type', 'text/javascript');
        response.setHeader('cache-control', 'no-store');
        response.end(cleanupSource);
      });
    },
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler() {
        if (server) return;
        const { files, bytes, warnings } = await finish(folder, { base, ...options });
        for (const line of warnings) console.warn(`okeru: ${line}`);
        console.warn(
          `okeru: ${String(files)} files (${(bytes / 1024).toFixed(0)} KB) are kept for use without a network`,
        );
      },
    },
  };
}
