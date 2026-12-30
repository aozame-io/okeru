/** The Vite plugin. It only calls finish() when the build is done, and clears old workers while developing. */
import { dirname, extname, join, resolve } from 'node:path';

import { withTags } from '../../core/src/app/head';
import { said } from '../../core/src/configFile';
import { baseOf, filePath, INDEX, ROOT } from '../../core/src/model/names';
import type { Serving } from '../../core/src/rust/again';
import { type Resolved, wasmPart, type WasmPart } from '../../core/src/rust/viteWasm';
import { makeApp, TYPES, type App } from './build/app';
import { pwaConfigIn } from './build/configFile';
import { settingsOf, workerOf } from './build/model/options';
import { report } from './build/report';
import { answerDev, type DevRequest } from './dev/push';
import { devWorker } from './dev/source';
import { finish, type FinishOptions } from './finish';

/** The part of Vite's plugin this uses, written here so that Vite is not a dependency. */
export type VitePlugin = {
  name: string;
  enforce: 'post';
  config: WasmPart['settings'];
  configResolved: (
    config: Resolved & {
      root: string;
      base: string;
      publicDir: string;
      build: { outDir: string; ssr: unknown };
      /** What is built. A framework with a server puts what browsers get in `client`. */
      environments?: Readonly<Record<string, { build: { outDir: string } }>>;
      /** Where vite.config.ts is, when there is one. */
      configFile?: string | undefined;
      configFileDependencies?: string[];
    },
  ) => Promise<void>;
  buildStart: WasmPart['check'];
  configureServer: (
    server: Serving & {
      middlewares: {
        use: (
          handle: (
            request: DevRequest,
            response: {
              statusCode: number;
              setHeader: (name: string, value: string) => void;
              end: (body?: string | Uint8Array) => void;
            },
            next: () => void,
          ) => void,
        ) => void;
      };
    },
  ) => () => void;
  transformIndexHtml: (page: string, context: { server?: unknown }) => Promise<string>;
  closeBundle: { order: 'post'; sequential: true; handler: (error?: Error) => Promise<void> };
  buildApp: { order: 'post'; handler: () => Promise<void> };
  /** Nitro takes this as a module of its own. */
  nitro: { name: string; setup: (nitro: Nitro) => void };
};

/** The part of Nitro this uses, written here so that Nitro is not a dependency. */
type Nitro = {
  options: { dev: boolean; output: { publicDir: string } };
  hooks: { hook: (name: 'vite:compile:before', run: () => Promise<void>) => unknown };
};

/** TanStack Start and React Router as a framework: their pages are written after everything is built. */
const PAGES_LATER = /^(?:tanstack-start|tanstack-react-start|react-router)(?=$|[-:])/u;

/** The plugin after this one that still writes pages when this one is asked to finish. */
function laterThan(
  own: string,
  plugins: readonly { name: string; buildApp?: unknown }[],
): string | undefined {
  const rest = plugins.slice(plugins.findIndex(({ name }) => name === own) + 1);
  return rest.find(({ name, buildApp }) => PAGES_LATER.test(name) && buildApp !== undefined)?.name;
}

export function okeru(given: FinishOptions = {}): VitePlugin {
  let options = given;
  let folder = '';
  let root = '';
  /** The folder `okeru push` is called in. `root` of Vite may be one inside it. */
  let besides = '';
  let assets = '';
  let shown: Promise<App | undefined> | undefined;
  /** The app as it is shown while developing, where a mistake is said and stops nothing. */
  const make = async (): Promise<App | undefined> => {
    try {
      // The screens are left out, since nobody installs from here and there are many
      const { settings } = settingsOf({ root, ...options, splash: false });
      return await makeApp(assets, settings);
    } catch (error) {
      console.warn(error instanceof Error ? error.message : error);
      return undefined;
    }
  };
  const showing = (): Promise<App | undefined> => {
    shown ??= make();
    return shown;
  };
  const wasm = wasmPart('okeru', (note) => {
    console.warn(`okeru: ${note}`);
  });
  let base = ROOT;
  let isApp = true;
  /** Finished when the framework is done, and not when the files for browsers are written. */
  let isLater = false;
  let byNitro = false;
  /** With the plugin of MSW, its worker is in no folder. */
  let mocked = false;
  const finishIn = async (at: string): Promise<void> => {
    report(await finish(at, { base, root, ...options }));
  };
  return {
    name: 'okeru',
    enforce: 'post',
    config: wasm.settings,
    buildStart: wasm.check,
    async configResolved(config) {
      folder = resolve(config.root, config.build.outDir);
      ({ root, publicDir: assets } = config);
      base = baseOf(config.base);
      mocked = config.plugins?.some(({ name }) => name === 'msw') ?? false;
      // Vite closes the bundle of the development server too, such as when it starts again
      const isServer = Boolean(config.build.ssr);
      isLater = config.plugins?.some(({ name }) => PAGES_LATER.test(name)) ?? false;
      // Vite calls this once for each environment of a framework, the server too, and the last call would win
      isApp = config.command === 'build' && (isLater || !isServer);
      if (isApp && isLater) {
        folder = resolve(config.root, config.environments?.['client']?.build.outDir ?? folder);
        const later = laterThan('okeru', config.plugins ?? []);
        if (later !== undefined) {
          throw new Error(
            `okeru: put okeru() last in \`plugins\` of vite.config.ts. ${later} comes after it, and writes pages that okeru would not see`,
          );
        }
      }
      const { configFile = join(root, 'vite.config.ts'), configFileDependencies } = config;
      besides = given.root ?? dirname(configFile);
      try {
        const file = await pwaConfigIn(besides);
        await wasm.prepare(besides, config);
        if (file === undefined) return;
        configFileDependencies?.push(file.path);
        options = { ...file.value, ...said(given) };
      } catch (error) {
        if (config.command === 'build') throw error;
        console.warn(error instanceof Error ? error.message : error);
      }
    },
    configureServer(server) {
      const { middlewares } = server;
      wasm.serve(server);
      middlewares.use((request, response, next) => {
        const path = request.url?.split('?')[0] ?? '';
        const name = path.startsWith(base) ? path.slice(base.length) : '';
        const send = (type: string, body: string | Uint8Array): void => {
          response.setHeader('content-type', type);
          response.setHeader('cache-control', 'no-store');
          response.end(body);
        };
        if (name === workerOf(options)) {
          void (async () => {
            send('text/javascript', await devWorker(assets, mocked));
          })();
          return;
        }
        const type = TYPES[extname(name)];
        if (type === undefined) {
          next();
          return;
        }
        void (async () => {
          const app = await showing();
          const draw = app?.files.get(filePath(name));
          if (draw === undefined) next();
          else send(type, draw());
        })();
      });
      // After everything else, so that a server of the app, also one behind a proxy, goes first
      return () => {
        middlewares.use((request, response, next) => {
          void (async () => {
            const answer = await answerDev(besides, request);
            if (answer === undefined) {
              next();
              return;
            }
            response.statusCode = answer.status;
            response.setHeader('content-type', 'application/json');
            response.setHeader('cache-control', 'no-store');
            response.end(await answer.text());
          })();
        });
      };
    },
    async transformIndexHtml(page, { server: developing }) {
      if (developing === undefined) return page;
      const app = await showing();
      return app === undefined ? page : withTags(page, app.tags(INDEX, base));
    },
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler(error) {
        // Vite calls this after a mistake, too, which is the one to be told
        if (!isApp || isLater || error !== undefined) return;
        await finishIn(folder);
      },
    },
    buildApp: {
      order: 'post',
      async handler() {
        if (isApp && isLater && !byNitro) await finishIn(folder);
      },
    },
    nitro: {
      name: 'okeru',
      setup({ options: { dev, output }, hooks }) {
        if (dev) return;
        // The server is built next, with the sizes of the files in it
        hooks.hook('vite:compile:before', async () => {
          if (!isLater) return;
          byNitro = true;
          await finishIn(output.publicDir);
        });
      },
    },
  };
}
