/** Shows how to install the app where only the person can do it: Safari has no way to ask, and apps such as LINE cannot install anything. */
import type { byHand } from './way';

type Guide = { readonly title: string; readonly steps: readonly string[] };
type Words = Record<NonNullable<ReturnType<typeof byHand>>, Guide> & { readonly close: string };

const ENGLISH: Words = {
  ios: {
    title: 'Add this app to your Home Screen',
    steps: [
      'Tap the Share button. If you do not see it, it is in the “…” menu.',
      'Scroll down and choose “Add to Home Screen”.',
      'Tap “Add”.',
    ],
  },
  mac: {
    title: 'Add this app to the Dock',
    steps: ['Open “File” in the menu bar.', 'Choose “Add to Dock…”.', 'Click “Add”.'],
  },
  browser: {
    title: 'Open this page in your browser',
    steps: [
      'Open the menu of this screen, such as “…”.',
      'Choose to open the page in Safari, Chrome or your browser.',
      'Install the app from there.',
    ],
  },
  close: 'Close',
};
const JAPANESE: Words = {
  ios: {
    title: 'ホーム画面に追加',
    steps: [
      '共有ボタンをタップします。見つからない場合は「…」のメニューの中にあります。',
      '下にスクロールして「ホーム画面に追加」を選びます。',
      '「追加」をタップします。',
    ],
  },
  mac: {
    title: 'Dock に追加',
    steps: [
      '画面上部のメニューバーで「ファイル」を開きます。',
      '「Dock に追加」を選びます。',
      '「追加」をクリックします。',
    ],
  },
  browser: {
    title: 'ブラウザで開く',
    steps: [
      'この画面の「…」などのメニューを開きます。',
      'Safari や Chrome などのブラウザで開く項目を選びます。',
      '開いたブラウザでインストールします。',
    ],
  },
  close: '閉じる',
};

/** Is over when the person has closed it. */
export async function showGuide(way: keyof Omit<Words, 'close'>): Promise<void> {
  const isJapanese = /^ja\b/iu.test(document.documentElement.lang || navigator.language);
  const words = isJapanese ? JAPANESE : ENGLISH;
  const { title, steps } = words[way];

  // The styles of the page do not reach in there, but its font does
  const host = document.createElement('div');
  const dialog = document.createElement('dialog');
  // Set from here, since a page may allow no <style> (CSP)
  dialog.style.cssText =
    'box-sizing:border-box;width:min(24rem,calc(100% - 2rem));padding:1.5rem;border:1px solid #8884;border-radius:1rem;line-height:1.6;text-align:start;box-shadow:0 .5rem 2rem #0006';
  const heading = document.createElement('h2');
  heading.id = 'title';
  heading.textContent = title;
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
  close.textContent = words.close;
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
