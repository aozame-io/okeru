/** The Vite plugin. It only calls pack() when the build is done. */
import { dirname, join, resolve } from 'node:path';

import { toldIn, webviewConfigIn } from './configFile';
import { MODULE, prepared } from './helperTypes';
import { pack } from './index';
import { tell } from './model/options';
import type { PackOptions } from './options';

/** The part of Vite's plugin this uses, written here so that Vite is not a dependency. */
export type VitePlugin = {
  name: string;
  enforce: 'post';
  /** What it was given, for `okeru-webview dev`. */
  api: Partial<PackOptions>;
  config: () => {
    optimizeDeps: { exclude: string[] };
    server: { watch: { ignored: ((path: string) => boolean)[] } };
  };
  configResolved: (config: {
    root: string;
    base: string;
    command: string;
    build: { outDir: string; ssr: unknown };
    plugins: readonly { name: string }[];
    /** Where vite.config.ts is, when there is one. */
    configFile?: string | undefined;
  }) => Promise<void>;
  closeBundle: { order: 'post'; sequential: true; handler: () => Promise<void> };
};

export const NAME = 'okeru-webview';

/** Makes the app for the system that the build runs on. What is left out is taken from `okeru.config.ts`. */
export function webview(given: Partial<PackOptions> = {}): VitePlugin {
  let folder = '.';
  let built = '';
  let isApp = false;
  let crate: string | undefined;
  return {
    name: NAME,
    enforce: 'post',
    api: given,
    config: () => ({
      // It changes with the helper, and Vite would keep the one of before
      optimizeDeps: { exclude: [MODULE] },
      server: {
        watch: {
          ignored: [
            (path) => crate !== undefined && resolve(path).startsWith(join(crate, 'target')),
          ],
        },
      },
    }),
    async configResolved({
      root,
      base,
      command,
      build,
      plugins,
      configFile = join(root, 'vite.config.ts'),
    }) {
      // Vite closes the bundle of the development server too
      const isServer = Boolean(build.ssr);
      isApp = command === 'build' && !isServer;
      folder = dirname(configFile);
      const { helper } = { ...(await webviewConfigIn(folder)), ...given };
      if (helper !== undefined) {
        const path = resolve(folder, helper);
        const isBuild = command === 'build';
        if ((await prepared(path, folder, !isBuild)) !== undefined) crate = path;
      }
      if (command !== 'build') return;
      built = resolve(root, build.outDir);
      if (!['/', './', ''].includes(base)) {
        throw new Error(
          `${NAME}: \`base\` is ${base}, but in the window the app is at /. Use webview() only in a build for /`,
        );
      }
      const names = plugins.map(({ name }) => name);
      if (names.indexOf('okeru') > names.indexOf(NAME)) {
        throw new Error(
          `${NAME}: write webview() after okeru() in \`plugins\`, so that the app has its manifest and icons`,
        );
      }
    },
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler() {
        if (!isApp) return;
        try {
          tell(`${await make()} is ready to open`);
        } catch (error) {
          throw new Error(`${NAME}: ${error instanceof Error ? error.message : String(error)}`, {
            cause: error,
          });
        }
      },
    },
  };

  async function make(): Promise<string> {
    const { page = built, outdir = 'native', ...rest } = await toldIn(folder, given);
    return pack({ ...rest, page: resolve(folder, page), outdir: resolve(folder, outdir) });
  }
}
