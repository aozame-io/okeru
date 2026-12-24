/**
 * The Nuxt module. The server is built with the sizes of the public files in it, so the app is finished after those
 * files and the prerendered pages are there, and before the server is built.
 */
import { cleanupSource } from './cleanup';
import { finish, type FinishOptions } from './finish';
import { report } from './report';

type DevEvent = { node: { res: { setHeader: (name: string, value: string) => unknown } } };
/** The part of Nuxt this uses, written here so that Nuxt is not a dependency. */
type Nuxt = {
  options: {
    dev: boolean;
    app: { baseURL: string };
    devServerHandlers: { route?: string; handler: (event: DevEvent) => string }[];
  };
  hook: (
    name: 'nitro:build:public-assets',
    run: (nitro: { options: { output: { publicDir: string } } }) => Promise<void>,
  ) => unknown;
};

export default function okeru(options: FinishOptions, nuxt: Nuxt): void {
  if (nuxt.options.dev) {
    nuxt.options.devServerHandlers.push({
      route: `/${options.worker ?? 'sw.js'}`,
      handler({ node }) {
        node.res.setHeader('content-type', 'text/javascript');
        node.res.setHeader('cache-control', 'no-store');
        return cleanupSource;
      },
    });
  }
  nuxt.hook('nitro:build:public-assets', async (nitro) => {
    report(
      await finish(nitro.options.output.publicDir, { base: nuxt.options.app.baseURL, ...options }),
    );
  });
}
