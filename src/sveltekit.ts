/**
 * For SvelteKit on a server. An adapter compresses the files and writes down their sizes while it runs, so what is
 * changed after it is served cut off, or not at all. The app is finished just before the adapter instead.
 */
import { finish, type FinishOptions } from './finish';
import { report } from './report';

/** The part of SvelteKit's builder this uses, written here so that SvelteKit is not a dependency. */
type Builder = {
  config: { paths: { base: string } };
  getClientDirectory: () => string;
  getBuildDirectory: (name: string) => string;
  prerendered: { pages: ReadonlyMap<string, unknown> };
};

// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- B is worked out from the adapter, whose builder is SvelteKit's own type
export function okeru<B extends Builder, A extends { adapt: (builder: B) => unknown }>(
  adapter: A,
  options: FinishOptions = {},
): A {
  return {
    ...adapter,
    async adapt(builder: B) {
      const pages = builder.prerendered.pages.size > 0;
      report(
        await finish(builder.getClientDirectory(), {
          base: `${builder.config.paths.base}/`,
          ...(pages ? { also: { '': builder.getBuildDirectory('output/prerendered/pages') } } : {}),
          ...options,
        }),
      );
      await adapter.adapt(builder);
    },
  };
}
