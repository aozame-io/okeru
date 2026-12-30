/** The Vite plugin. It only calls pack() when the build is done. */
import { dirname, join, resolve } from 'node:path';

import { isIn } from '../../core/src/isIn';
import type { Serving } from '../../core/src/rust/again';
import { checkCalls } from '../../core/src/rust/typeCheck';
import type { Answering } from '../../core/src/rust/uncached';
import { type Resolved, wasmPart, type WasmPart } from '../../core/src/rust/viteWasm';
import { toldIn, webviewConfigIn } from './configFile';
import { checkRust, type Line } from './fits';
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
  config: WasmPart['settings'];
  configResolved: (
    config: Resolved & {
      root: string;
      base: string;
      build: { outDir: string; ssr: unknown };
      plugins: readonly { name: string }[];
      /** Where vite.config.ts is, when there is one. */
      configFile?: string | undefined;
    },
  ) => Promise<void>;
  buildStart: () => Promise<void>;
  configureServer: (server: Answering & Serving) => void;
  closeBundle: { order: 'post'; sequential: true; handler: (error?: Error) => Promise<void> };
};

export const NAME = 'okeru-webview';

/** Makes the app for the system that the build runs on. What is left out is taken from `okeru.config.ts`. */
export function webview(given: Partial<PackOptions> = {}): VitePlugin {
  let folder = '.';
  let built = '';
  let isApp = false;
  let hasHelper = false;
  let rust: readonly Line[] = [];
  let target: string | undefined;
  const wasm = wasmPart(NAME, tell);
  return {
    name: NAME,
    enforce: 'post',
    api: given,
    config(user, env) {
      const { optimizeDeps, server } = wasm.settings(user, env);
      return {
        // It changes with the helper, and Vite would keep the one of before
        optimizeDeps: { exclude: [MODULE, ...optimizeDeps.exclude] },
        server: {
          watch: {
            ignored: [
              (path) => target !== undefined && isIn(path, target),
              ...server.watch.ignored,
            ],
          },
        },
      };
    },
    async configResolved(config) {
      const { root, base, command, build, plugins } = config;
      const { configFile = join(root, 'vite.config.ts') } = config;
      // Vite closes the bundle of the development server too
      const isServer = Boolean(build.ssr);
      isApp = command === 'build' && !isServer;
      folder = dirname(configFile);
      const { helper } = { ...(await webviewConfigIn(folder)), ...given };
      if (helper !== undefined) {
        const path = resolve(folder, helper);
        const made = await prepared(path, folder, command !== 'build');
        if (made !== undefined) target = dirname(dirname(made.program));
        hasHelper = made?.isKnown === true;
        rust = made?.rust ?? [];
      }
      await wasm.prepare(folder, config);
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
    async buildStart() {
      // Vite starts with this once all plugins have written what the page may import
      if (isApp && hasHelper) await checkCalls(MODULE, folder, tell);
      await wasm.check();
      if (isApp) await checkRust(rust, folder);
    },
    configureServer: wasm.serve,
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler(mistake) {
        // Vite calls this after a mistake, too, which is the one to be told
        if (!isApp || mistake !== undefined) return;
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
