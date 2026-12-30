/**
 * The Nuxt module. The server is built with the sizes of the public files in it, so the app is finished after those
 * files and the prerendered pages are there, and before the server is built.
 */
import { extname, resolve } from 'node:path';

import { kindOf } from '../../core/src/app/head';
import { said } from '../../core/src/configFile';
import { baseOf, INDEX } from '../../core/src/model/names';
import { makeApp, TYPES } from './build/app';
import { pwaConfigIn } from './build/configFile';
import { settingsOf, workerOf } from './build/model/options';
import { report } from './build/report';
import { devWorker } from './dev/source';
import { finish, type FinishOptions } from './finish';

type DevEvent = { node: { res: { setHeader: (name: string, value: string) => unknown } } };
type Attributes = Record<string, unknown>;
/** The part of Nuxt this uses, written here so that Nuxt is not a dependency. */
type Nuxt = {
  options: {
    dev: boolean;
    rootDir: string;
    /** Nuxt starts again when one of these changes. */
    watch?: unknown[];
    dir: { public: string };
    app: { baseURL: string; head: { link?: Attributes[]; meta?: Attributes[] } };
    devServerHandlers: { route?: string; handler: (event: DevEvent) => string | Uint8Array }[];
  };
  hook: (
    name: 'nitro:build:public-assets',
    run: (nitro: { options: { output: { publicDir: string } } }) => Promise<void>,
  ) => unknown;
};

export default async function okeru(given: FinishOptions, nuxt: Nuxt): Promise<void> {
  const { rootDir, dev, app: site, devServerHandlers } = nuxt.options;
  const file = await pwaConfigIn(given.root ?? rootDir);
  if (file !== undefined) nuxt.options.watch?.push(file.path);
  const options = { ...file?.value, ...said(given) };
  const settings = { root: rootDir, ...options };
  const serve = (name: string, type: string, body: () => string | Uint8Array): void => {
    devServerHandlers.push({
      route: `/${name}`,
      handler({ node }) {
        node.res.setHeader('content-type', type);
        node.res.setHeader('cache-control', 'no-store');
        return body();
      },
    });
  };
  // Nuxt makes its pages on the server too, where no file could be changed, so it gets the tags for the head
  const { settings: checked } = settingsOf({
    ...settings,
    splash: dev ? false : (options.splash ?? false),
  });
  const app = await makeApp(resolve(rootDir, nuxt.options.dir.public), checked);
  app.tags(INDEX, baseOf(site.baseURL)).forEach(({ tag, attributes }) => {
    site.head[tag] ??= [];
    const there = site.head[tag];
    const same = there.some(
      (other) => kindOf(other) === kindOf(attributes) && other['media'] === attributes['media'],
    );
    if (!same) there.push({ ...attributes });
  });
  if (dev) {
    const source = await devWorker(resolve(rootDir, nuxt.options.dir.public));
    serve(workerOf(options), 'text/javascript', () => source);
    app.files.forEach((draw, name) => {
      serve(name, TYPES[extname(name)] ?? 'application/json', draw);
    });
  }
  nuxt.hook('nitro:build:public-assets', async (nitro) => {
    report(await finish(nitro.options.output.publicDir, { base: site.baseURL, ...settings }));
  });
}
