/** ガイドのサイトを書き出す。切れたリンクと、目次（docs/pwa/README.md など）に無いページで落ちる */
import { cp } from 'node:fs/promises';
import { join } from 'node:path';

import { buildDocs, serveDocs } from '@najimu/docs';

import config from './docs.config';
import { writeJapaneseFont } from './japaneseFont';
import { writeMoved } from './moved';

/** `out` は、リポジトリの根からの場所。書き出したフォルダを返す */
export async function buildSite(out = config.out): Promise<string> {
  const { out: written } = await buildDocs({ ...config, out });
  // トップページの絵と動画。Markdown の中からは指していないので、ここで写す
  await cp('docs/images', join(written, 'images'), { recursive: true });
  await writeJapaneseFont('.', written);
  await writeMoved(written);
  return written;
}

/** 書きながら見るとき。Markdown を直すと、読み直したときに出る。日本語の書体と、サンプルアプリは無い */
export const serveSite = (): Promise<URL> =>
  serveDocs(config, {
    // トップページの絵と動画
    fetch: async (path) => {
      if (!path.startsWith('images/')) return undefined;
      const file = Bun.file(`docs/${path}`);
      return (await file.exists()) ? new Response(file) : undefined;
    },
  });
