import { defineConfig } from '@soroe/soroe';

import { shared } from '../shared/config';

/** 入口のカタログ。ほかの道具で描くカタログ（../react など）も、サイドバーに並べる */
export default defineConfig({
  ...shared,
  title: 'okeru のカタログ',
  renderer: 'hono',
  // scripts/catalog.ts が隣のフォルダに置く。1 つだけ開いているとき（soroe dev）には無い
  refs:
    process.env['COMPOSED'] === undefined
      ? {}
      : {
          react: { title: 'React', url: './react' },
          preact: { title: 'Preact', url: './preact' },
          vue: { title: 'Vue', url: './vue' },
          svelte: { title: 'Svelte', url: './svelte' },
        },
});
