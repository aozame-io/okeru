/** @okeru/webview の動画に出す、Tauri との大きさの比べ */
import type { Locale } from './apps';

/**
 * ほぼ空のアプリのインストーラー（MB）。GitHub Actions で、同じ中身を 2 つの道具で作って測った（ブランチ bench/tauri-fix の
 * bench/tauri。Tauri は、公式の案内どおりに小さくする設定。macOS は両方の CPU 向け。1 種類の CPU だけなら 0.94 と 0.98）。okeru の窓か Tauri の版が変わったら、測り直して直す。
 */
const INSTALLERS = {
  tauri: '2.13.1',
  sizes: [
    ['macOS', 1.8, 2.01],
    ['Windows', 0.66, 0.83],
    ['Linux', 0.87, 1.12],
  ],
} as const;

const WORDS = {
  ja: {
    title: 'インストーラーのサイズ',
    notes: [
      `Tauri ${INSTALLERS.tauri}（サイズ優先の設定）と、2026 年 12 月に GitHub Actions で比較。`,
      'macOS は、Apple シリコンと Intel の両方に対応したアプリ。',
      'インストール後のサイズは、Tauri の方が小さい場合もあります',
    ],
  },
  en: {
    title: 'Size of the installer',
    notes: [
      `Compared on GitHub Actions in December 2026 with Tauri ${INSTALLERS.tauri}, set to be small.`,
      'On macOS, for Apple silicon and Intel in one app.',
      'Once installed, an app may be smaller with Tauri',
    ],
  },
};
const MOST = Math.max(...INSTALLERS.sizes.flatMap(([, own, tauri]) => [own, tauri]));
const bar = (look: string, mb: number): string =>
  `<i class="${look}" style="width:${String((mb / MOST) * 100)}%">${mb.toFixed(2)} MB</i>`;

export function versus(locale: Locale): string {
  const { title, notes } = WORDS[locale];
  const rows = INSTALLERS.sizes.map(
    ([system, own, tauri]) =>
      `<div><b>${system}</b><span>okeru</span>${bar('own', own)}<span>Tauri</span>${bar('', tauri)}</div>`,
  );
  return `<div class="big">${title}</div><div class="versus">${rows.join('')}</div><div class="note">${notes.join('<br>')}</div>`;
}
