/**
 * 動画と、サイトの絵（../pictures.ts）に出す書体。撮る機械に入っているフォントに頼ると、日本語が中国語の字形になることがある。
 * どの枠（中のアプリも）にも同じ書体を読み込ませ、ほかのフォントで出た字があれば、撮るのを止める。
 * 日本語と文章の英字は Noto Sans JP、コードの英字は Najimu Mono（どちらも SIL OFL 1.1）。
 */
import type { BrowserContext, CDPSession, Page } from '@playwright/test';

import { readCodeFont } from '../../../../site/codeFont';
import { japaneseFaces } from '../../../../site/japaneseFont';

const TEXT = 'Film Sans';
const CODE = 'Film Mono';

/** どのファイルにも書いていなくても出る字。英数字と記号（空白から ~ まで）と、ブラウザが書く日付 */
const ALWAYS = `${String.fromCodePoint(...Array.from({ length: 95 }, (_, at) => at + 32))}年月日時分秒曜火水木金土午前後`;

const dataUrl = (font: Uint8Array): string =>
  `url("data:font/woff2;base64,${Buffer.from(font).toString('base64')}") format("woff2")`;

/** `files`（台本やアプリのソース）に出てくる字を、`context` で開く全部の枠に読み込ませる。ページを開く前に呼ぶ */
export async function loadFonts(context: BrowserContext, files: string[]): Promise<void> {
  const texts = await Promise.all(files.map((file) => Bun.file(file).text()));
  const used = new Set(Array.from(ALWAYS + texts.join(''), (char) => char.codePointAt(0) ?? 0));
  const japanese = await japaneseFaces(used);
  const faces = japanese.map(
    ({ font, range }) =>
      `@font-face{font-family:"${TEXT}";font-weight:400 700;src:${dataUrl(font)};unicode-range:${range}}`,
  );
  const text = `"${TEXT}"`;
  const code = `"${CODE}",${text}`;
  const css = [
    ...faces,
    `@font-face{font-family:"${CODE}";font-weight:100 900;src:${dataUrl(await readCodeFont())}}`,
    // Najimu のアプリは、変数で書体を選ぶ
    `:root{--najimu-font:${text} !important;--najimu-font-mono:${code} !important}`,
    `body, button, input, textarea, select{font-family:${text} !important}`,
    `pre, code, kbd, samp{font-family:${code} !important}`,
  ].join('\n');
  // 電波を切った所でも読めるように、通信せず、文字列のまま渡す
  await context.addInitScript((rules) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(rules);
    document.adoptedStyleSheets.push(sheet);
    document.fonts.forEach((face) => void face.load());
  }, css);
}

type Tree = Awaited<ReturnType<typeof readTree>>;

async function readTree(session: CDPSession) {
  const { root } = await session.send('DOM.getDocument', { depth: -1, pierce: true });
  return root;
}

/** 字を直に持つ要素。中の枠と、入力欄の中も見る */
function withText(node: Tree): Tree[] {
  const children = node.children ?? [];
  const inner = [
    ...children,
    ...(node.shadowRoots ?? []),
    ...(node.contentDocument === undefined ? [] : [node.contentDocument]),
  ].flatMap(withText);
  const own = children.some((child) => child.nodeType === 3 && child.nodeValue.trim() !== '');
  return own && !['STYLE', 'SCRIPT'].includes(node.nodeName) ? [node, ...inner] : inner;
}

/** いま出ている字が全部 `loadFonts` の書体かを確かめる道具。違えば、字とフォントの名前を挙げて止める */
export async function watchFonts(page: Page): Promise<() => Promise<void>> {
  await page.evaluate(() => document.fonts.ready);
  const session = await page.context().newCDPSession(page);
  await session.send('DOM.enable');
  await session.send('CSS.enable');
  return async () => {
    const strange = await Promise.all(
      withText(await readTree(session)).map(async (node) => {
        // 調べる間に消えた要素は飛ばす
        const found = await session
          .send('CSS.getPlatformFontsForNode', { nodeId: node.nodeId })
          .catch(() => ({ fonts: [] }));
        const names = found.fonts
          .filter((font) => !font.isCustomFont)
          .map((font) => font.familyName);
        const text = (node.children ?? []).map((child) => child.nodeValue).join('');
        return names.length === 0 ? [] : [`「${text.trim()}」が ${names.join('・')}`];
      }),
    );
    if (strange.flat().length > 0)
      throw new Error(`読み込ませた書体でない字がある: ${strange.flat().join('、')}`);
  };
}
