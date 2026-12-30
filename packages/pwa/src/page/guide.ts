/** Shows how to install the app where only the person can do it: Safari has no way to ask, and apps such as LINE cannot install anything. */
import { type Localized, textFor } from '../../../core/src/languages';
import type { byHand } from './way';

/**
 * What okeru says in the page. Each is one text for everyone, or one for each language: `{ ko: '닫기' }`. For the languages that you leave
 * out, it stays as okeru says it: in Japanese or English.
 */
export type PwaTexts = {
  /** Above the steps on an iPhone and an iPad: `Add this app to your Home Screen`. */
  addToHomeScreen?: Localized;
  /** One step on each line. */
  addToHomeScreenSteps?: Localized;
  /** Above the steps in Safari on a Mac: `Add this app to the Dock`. */
  addToDock?: Localized;
  /** One step on each line. */
  addToDockSteps?: Localized;
  /** Above the steps in an app such as LINE, which cannot install anything: `Open this page in your browser`. */
  openInBrowser?: Localized;
  /** One step on each line. */
  openInBrowserSteps?: Localized;
  /** The button under the steps: `Close`. */
  close?: Localized;
};

const OWN = {
  addToHomeScreen: { en: 'Add this app to your Home Screen', ja: 'ホーム画面に追加' },
  addToHomeScreenSteps: {
    en: `Tap the Share button. If you do not see it, it is in the “…” menu.
Scroll down and choose “Add to Home Screen”.
Tap “Add”.`,
    ja: `共有ボタンをタップします。見つからない場合は「…」のメニューの中にあります。
下にスクロールして「ホーム画面に追加」を選びます。
「追加」をタップします。`,
  },
  addToDock: { en: 'Add this app to the Dock', ja: 'Dock に追加' },
  addToDockSteps: {
    en: `Open “File” in the menu bar.
Choose “Add to Dock…”.
Click “Add”.`,
    ja: `画面上部のメニューバーで「ファイル」を開きます。
「Dock に追加」を選びます。
「追加」をクリックします。`,
  },
  openInBrowser: { en: 'Open this page in your browser', ja: 'ブラウザで開く' },
  openInBrowserSteps: {
    en: `Open the menu of this screen, such as “…”.
Choose to open the page in Safari, Chrome or your browser.
Install the app from there.`,
    ja: `この画面の「…」などのメニューを開きます。
Safari や Chrome などのブラウザで開く項目を選びます。
開いたブラウザでインストールします。`,
  },
  close: { en: 'Close', ja: '閉じる' },
} as const satisfies Record<keyof PwaTexts, Record<string, string>>;
const TITLES = { ios: 'addToHomeScreen', mac: 'addToDock', browser: 'openInBrowser' } as const;

/** Is over when the person has closed it. */
export async function showGuide(
  way: NonNullable<ReturnType<typeof byHand>>,
  texts: PwaTexts = {},
): Promise<void> {
  const language = document.documentElement.lang || navigator.language;
  const word = (name: keyof PwaTexts): string => textFor(texts[name], OWN[name], language);
  const title = TITLES[way];
  const steps = word(`${title}Steps`)
    .split('\n')
    .filter((step) => step.trim() !== '');

  // The styles of the page do not reach in there, but its font does
  const host = document.createElement('div');
  const dialog = document.createElement('dialog');
  // Set from here, since a page may allow no <style> (CSP)
  dialog.style.cssText =
    'box-sizing:border-box;width:min(24rem,calc(100% - 2rem));padding:1.5rem;border:1px solid #8884;border-radius:1rem;line-height:1.6;text-align:start;box-shadow:0 .5rem 2rem #0006';
  // The page may be written to the other side
  dialog.dir = 'auto';
  const heading = document.createElement('h2');
  heading.id = 'title';
  heading.textContent = word(title);
  heading.style.cssText = 'margin:0;font-size:1.2em;line-height:1.4';
  dialog.setAttribute('aria-labelledby', heading.id);
  const list = document.createElement('ol');
  list.style.cssText = 'margin:1rem 0 1.5rem;padding-inline-start:1.5em';
  list.append(
    ...steps.map((step) => {
      const item = document.createElement('li');
      item.textContent = step;
      item.style.cssText = 'margin-block:.5rem';
      return item;
    }),
  );
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = word('close');
  close.style.cssText =
    'display:block;width:100%;min-height:44px;border:1px solid;border-radius:.6rem;background:none;color:inherit;font:inherit;cursor:pointer';
  dialog.append(heading, list, close);
  host.attachShadow({ mode: 'open' }).append(dialog);
  document.body.append(host);

  const closed = new Promise((resolve) => {
    dialog.addEventListener('close', resolve, { once: true });
  });
  close.addEventListener('click', () => {
    dialog.close();
  });
  dialog.showModal();
  await closed;
  host.remove();
}
