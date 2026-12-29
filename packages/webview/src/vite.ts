/** The Vite plugin. It only calls pack() when the build is done. */
import { dirname, join, resolve } from 'node:path';

import { said } from '../../pwa/src/configFile';
import { versionIn, webviewConfigIn } from './configFile';
import { pack } from './index';
import { tell } from './model/options';
import type { PackOptions } from './options';

/** The part of Vite's plugin this uses, written here so that Vite is not a dependency. */
export type VitePlugin = {
  name: string;
  apply: 'build';
  enforce: 'post';
  configResolved: (config: {
    root: string;
    base: string;
    build: { outDir: string; ssr: unknown };
    plugins: readonly { name: string }[];
    /** Where vite.config.ts is, when there is one. */
    configFile?: string | undefined;
  }) => void;
  closeBundle: { order: 'post'; sequential: true; handler: () => Promise<void> };
};

const NAME = 'okeru-webview';

/** Makes the app for the system that the build runs on. What is left out is taken from `okeru.config.ts`. */
export function webview(given: Partial<PackOptions> = {}): VitePlugin {
  let folder = '.';
  let built = '';
  let isServer = false;
  return {
    name: NAME,
    apply: 'build',
    enforce: 'post',
    configResolved({ root, base, build, plugins, configFile = join(root, 'vite.config.ts') }) {
      folder = dirname(configFile);
      built = resolve(root, build.outDir);
      isServer = Boolean(build.ssr);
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
        if (isServer) return;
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
    const { installer: _installer, ...file } = await webviewConfigIn(folder);
    const own = said(given);
    const { id, ...rest } = { ...file, ...own };
    if (id === undefined) {
      throw new Error(
        '`id` is missing: what the app is called among all apps, such as io.example.app',
      );
    }
    const version = rest.version ?? (await versionIn(folder));
    return pack({
      ...rest,
      id,
      page: own.page === undefined ? (file.page ?? built) : resolve(folder, own.page),
      outdir: resolve(folder, own.outdir ?? file.outdir ?? 'native'),
      ...(version === undefined ? {} : { version }),
    });
  }
}
