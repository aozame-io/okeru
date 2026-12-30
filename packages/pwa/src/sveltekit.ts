/**
 * For SvelteKit on a server. An adapter compresses the files and writes down their sizes while it runs, so what is
 * changed after it is served cut off, or not at all. The app is finished just before the adapter instead.
 */
import { said } from '../../core/src/configFile';
import { pwaConfigIn } from './build/configFile';
import { report } from './build/report';
import { finish, type FinishOptions } from './finish';

/** The part of SvelteKit's builder this uses, written here so that SvelteKit is not a dependency. */
type Builder = {
  config: { paths: { base: string } };
  getClientDirectory: () => string;
  getBuildDirectory: (name: string) => string;
  prerendered: { pages: ReadonlyMap<string, unknown> };
};

export function okeru<A extends { adapt: (builder: never) => unknown }>(
  adapter: A,
  options: FinishOptions = {},
): A {
  return {
    ...adapter,
    async adapt(builder: Builder) {
      const file = await pwaConfigIn(options.root ?? process.cwd());
      const pages = builder.prerendered.pages.size > 0;
      report(
        await finish(builder.getClientDirectory(), {
          base: `${builder.config.paths.base}/`,
          ...(pages ? { also: { '': builder.getBuildDirectory('output/prerendered/pages') } } : {}),
          ...file?.value,
          ...said(options),
        }),
      );
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it is the builder SvelteKit gave, of which this knows a part
      await adapter.adapt(builder as never);
    },
  };
}
