/**
 * 動画と、サイトの絵（../pictures.ts）に出す書体。撮る機械に入っているフォントに頼ると、日本語が中国語の字形になることがある。
 * 日本語と文章の英字は Noto Sans JP、コードの英字は Najimu Mono（どちらも SIL OFL 1.1）。
 */
import { filmFonts, type FilmFonts } from '@aozame/dev-tools/film';
import type { BrowserContext } from '@playwright/test';

const TEXT = 'Film Sans';
const CODE = 'Film Mono';

/** どのファイルにも書いていなくても出る字。英数字と記号（空白から ~ まで）と、ブラウザが書く日付 */
const ALWAYS = `${String.fromCodePoint(...Array.from({ length: 95 }, (_, at) => at + 32))}年月日時分秒曜火水木金土午前後`;

/** `files`（台本やアプリのソース）に出てくる字を、`context` で開く全部の枠に読み込ませる。ページを開く前に呼ぶ */
export async function loadFonts(context: BrowserContext, files: string[]): Promise<FilmFonts> {
  const texts = await Promise.all(files.map((file) => Bun.file(file).text()));
  const text = `"${TEXT}"`;
  const code = `"${CODE}",${text}`;
  const fonts = await filmFonts(
    [
      {
        css: import.meta.resolve('@fontsource-variable/noto-sans-jp/index.css'),
        as: [TEXT],
      },
      { css: import.meta.resolve('@najimu/theme/fonts.css'), family: 'Najimu Mono', as: [CODE] },
    ],
    {
      // 電波を切った所でも読めるように、通信せず、画面に埋め込む
      embed: ALWAYS + texts.join(''),
      css: [
        // Najimu のアプリは、変数で書体を選ぶ
        `:root{--najimu-font:${text} !important;--najimu-font-mono:${code} !important}`,
        `body, button, input, textarea, select{font-family:${text} !important}`,
        `pre, code, kbd, samp{font-family:${code} !important}`,
      ].join('\n'),
    },
  );
  await fonts.into(context);
  return fonts;
}
