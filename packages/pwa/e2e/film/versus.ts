/** @okeru/webview の動画に出す、ほかのツールとの比べ（インストーラーのサイズと、作り直す時間） */
import type { Locale } from './apps';

const TOOLS = ['okeru', 'Tauri', 'Electron'] as const;
const SYSTEMS = ['Windows', 'Linux'] as const;

/**
 * ほぼ空の同じアプリの、インストーラー（MB）と、画面を 1 行直してインストーラーを作り直す時間（秒、中央値）。
 * GitHub Actions の windows-2025 と ubuntu-24.04 で測った（ブランチ bench/tauri-fix）。@okeru/webview 0.1.0、Tauri 2.13.1（公式の案内の、
 * 最も小さくする設定）、Electron 45.8.2（electron-builder 26.18.0 の既定）。macOS は、Electron と、Apple シリコンだけの okeru の時間が
 * 未測定なので出さない。okeru の窓か相手の版が変わったら、測り直して直す。
 */
const FOUND = {
  size: [
    [0.66, 0.83, 121],
    [0.87, 1.12, 101],
  ],
  time: [
    [1.2, 31, 43],
    [0.2, 21, 62],
  ],
} as const;
type Kind = keyof typeof FOUND;

const WORDS = {
  ja: {
    size: {
      title: 'インストーラーのサイズ',
      unit: 'MB',
      notes: ['インストール後のサイズは、Tauri の方が小さい場合もあります'],
    },
    time: {
      title: 'アプリを作り直す時間',
      unit: '秒',
      notes: [
        '画面を 1 行直して、インストーラーを作り直すまでの時間。',
        '起動の速さは Tauri と同じくらいで、Electron の方が速い結果でした',
      ],
    },
    tested:
      'okeru webview 0.1.0、Tauri 2.13.1（サイズ優先の設定）、Electron 45.8.2 を、2026 年 12 月に GitHub Actions で比較。<br>macOS は測定中。',
  },
  en: {
    size: {
      title: 'Size of the installer',
      unit: 'MB',
      notes: ['Once installed, an app may be smaller with Tauri'],
    },
    time: {
      title: 'Time to make the app again',
      unit: 's',
      notes: [
        'From a change of one line in the page to a new installer.',
        'Apps start about as fast as with Tauri, and faster with Electron',
      ],
    },
    tested:
      '@okeru/webview 0.1.0, Tauri 2.13.1 (set to be small) and Electron 45.8.2, on GitHub Actions in December 2026.<br>macOS is still to be measured.',
  },
};

export function versus(locale: Locale, kind: Kind): string {
  const { title, unit, notes } = WORDS[locale][kind];
  const most = Math.max(...FOUND[kind].flat());
  const rows = FOUND[kind].map((values, system) => {
    const bars = values.map(
      (value, tool) =>
        `<span>${TOOLS[tool] ?? ''}</span><p><i style="width:${String((value / most) * 82)}%"></i>${String(value)} ${unit}</p>`,
    );
    return `<div><b>${SYSTEMS[system] ?? ''}</b>${bars.join('')}</div>`;
  });
  return `<div class="big">${title}</div><div class="versus">${rows.join('')}</div><div class="note">${[WORDS[locale].tested, ...notes].join('<br>')}</div>`;
}

/** 比べる相手が何のツールか */
export function rivals(locale: Locale): string {
  const what = {
    ja: ['OS の WebView で表示する', 'ブラウザを同梱して表示する'],
    en: ['Shows the page in the web view of the system', 'Packs a browser to show the page'],
  }[locale];
  return `<div class="big">${{ ja: 'デスクトップアプリを作るツール', en: 'Tools that make desktop apps' }[locale]}</div><div class="grid two">${['Tauri', 'Electron'].map((name, at) => `<div>${name}<small>${what[at] ?? ''}</small></div>`).join('')}</div>`;
}
