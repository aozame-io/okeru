/** ガイドのサイトを書き出す。切れたリンクと、目次（docs/pwa/README.md など）に無いページで落ちる */
import { cp } from 'node:fs/promises';
import { join } from 'node:path';

import { buildDocs, serveDocs } from '@najimu/docs';

import config from './docs.config';
import { writeJapaneseFont } from './japaneseFont';
import { writeMoved } from './moved';

/** AI に渡す Markdown の頭に、どのパッケージのものかを書く。@najimu/docs が書くようになったら消す */
async function namePackages(out: string): Promise<void> {
  const files = await Array.fromAsync(new Bun.Glob('**/{pwa,webview}/**/*.md').scan({ cwd: out }));
  await Promise.all(
    files.map(async (file) => {
      const page = Bun.file(join(out, file));
      const name = /^(?:ja\/)?(\w+)/u.exec(file)?.[1] ?? '';
      const text = await page.text();
      await page.write(text.replace(/^okeru: (.+)$/mu, `package: "@okeru/${name}"\nversion: "$1"`));
    }),
  );
}

/** SNS に貼ったとき、前のサイトと同じく絵を大きく出す。@najimu/docs の設定で選べるようになったら消す */
async function enlargeCards(out: string): Promise<void> {
  const files = await Array.fromAsync(new Bun.Glob('**/*.html').scan({ cwd: out }));
  await Promise.all(
    files.map(async (file) => {
      const page = Bun.file(join(out, file));
      const html = await page.text();
      const small = '<meta name="twitter:card" content="summary">';
      await page.write(html.replace(small, small.replace('summary', 'summary_large_image')));
    }),
  );
}

/** `out` は、リポジトリの根からの場所。書き出したフォルダを返す */
export async function buildSite(out = config.out): Promise<string> {
  const { out: written } = await buildDocs({ ...config, out });
  await namePackages(written);
  await enlargeCards(written);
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
