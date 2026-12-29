/**
 * サイトから無くなったアドレスに置く、いまのアドレスへ送るだけの HTML。
 *
 * ガイドは 2026-12-29 にパッケージごとの 2 つに分けた。前のアドレスは、npm に出した README、`okeru doctor` の出す言葉、
 * ほかのサイトからのリンクに残っている。`#` の後ろは、送った先に同じ見出しがあれば効く。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { REPO, SITE } from './meta';
import { LANGUAGES } from './pages';

/** 前のページの名前と、いまの場所 */
export const MOVED: Readonly<Record<string, string>> = {
  guide: 'pwa/introduction',
  'first-app': 'pwa/first-app',
  frameworks: 'pwa/frameworks/',
  moving: 'pwa/moving',
  examples: 'pwa/examples',
  offline: 'pwa/offline',
  updates: 'pwa/updates',
  installing: 'pwa/install-button',
  'signing-in': 'pwa/signing-in',
  sending: 'pwa/sending',
  notifications: 'pwa/notifications',
  sharing: 'pwa/sharing',
  window: 'webview/',
  troubleshooting: 'pwa/troubleshooting',
  reference: 'pwa/api/',
};

const forwardPage = (to: string): string => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>This page has moved</title>
    <link rel="canonical" href="${to}" />
    <meta name="robots" content="noindex" />
    <script>
      location.replace(${JSON.stringify(to)} + location.search + location.hash);
    </script>
    <noscript><meta http-equiv="refresh" content="0; url=${to}" /></noscript>
  </head>
  <body>
    <a href="${to}">This page has moved</a>
  </body>
</html>
`;

/** 開発する人のための比較の表。前はサイトのページにもなっていた（英語だけ） */
const FEATURES = `${REPO}/blob/main/docs/features.md`;

/** GitHub Pages は /offline で offline.html を出す */
export async function writeMoved(out: string): Promise<void> {
  await writeFile(join(out, 'features.html'), forwardPage(FEATURES));
  await Promise.all(
    LANGUAGES.map(async ({ folder }) => {
      await mkdir(join(out, folder), { recursive: true });
      const base = SITE + folder;
      await Promise.all(
        Object.entries(MOVED).map(([page, to]) =>
          writeFile(join(out, folder, `${page}.html`), forwardPage(base + to)),
        ),
      );
    }),
  );
}
