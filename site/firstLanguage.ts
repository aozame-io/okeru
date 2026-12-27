/**
 * 初めて来た人に、ブラウザの言語のページを出す。英語のページの <head> に入れる（config.ts。soroe と同じ）。
 *
 * - 言語のメニューで選んだ人には、選んだ言語を出し続ける（theme/index.ts が覚える）
 * - `/ja/` のページは、そのまま開く（このスクリプトを入れない）
 */

/** 選んだ言語を覚えておく localStorage のキー。値は VitePress の locales のキー（英語は `root`） */
export const LANGUAGE_KEY = 'okeru-site-language';

type Page = {
  location: Pick<Location, 'origin' | 'pathname' | 'search' | 'hash' | 'replace'>;
  document: Pick<Document, 'referrer'>;
  navigator: Pick<Navigator, 'languages'>;
  localStorage: Pick<Storage, 'getItem' | 'setItem'>;
};

/** 文字列にしてページに書くので、外の変数を使わない */
export function openFirstLanguage(page: Page, base: string, key: string): void {
  const { origin, pathname, search, hash } = page.location;
  const path = pathname.slice(base.length);
  const from = page.document.referrer.split(/[?#]/u, 1)[0];
  // 日本語のページから「English」を新しいタブで開いた。これも、選んだことになる
  const choseEnglish = from === `${origin}${base}ja/${path}`;
  let chosen: string | null = null;
  try {
    if (choseEnglish) page.localStorage.setItem(key, 'root');
    chosen = page.localStorage.getItem(key);
  } catch {
    // 保存を禁じているブラウザ。毎回ブラウザの言語で決める
  }
  if (choseEnglish) return;
  const known = page.navigator.languages
    .map((tag) => tag.toLowerCase().split('-', 1)[0])
    .find((language) => language === 'en' || language === 'ja');
  if ((chosen ?? known) !== 'ja') return;
  // 戻るボタンで英語のページに戻って、また飛ばされることがないように、履歴を置き換える
  page.location.replace(`${base}ja/${path}${search}${hash}`);
}

/** <head> に書くスクリプト */
export const firstLanguageScript = (base: string): string =>
  `(${openFirstLanguage.toString()})(window,${JSON.stringify(base)},${JSON.stringify(LANGUAGE_KEY)})`;
