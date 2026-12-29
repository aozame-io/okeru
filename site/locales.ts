/** サイトの言葉。設定（docs.config.ts）と、ブラウザでも動く絵（picture.tsx）の両方が読むので、値だけを書く */
export type Guide = 'pwa' | 'webview';
export const NAMES: readonly Guide[] = ['pwa', 'webview'];

type Words = {
  /** 検索エンジンと llms.txt に出る説明 */
  description: string;
  /** 上のバー */
  nav: { guide: string; api: string; examples: string; whatsNew: string };
  /** パッケージのトップページの絵。`watch` を押すと、紹介の動画になる */
  picture: { pwa: { alt: string; watch: string }; webview: { alt: string } };
  /** パッケージごとの説明 */
  descriptions: Record<Guide, string>;
  /** `> [!IMPORTANT]` の箱の名前。ほかの箱の名前は @najimu/docs にある */
  important: string;
  footer: string;
};

export const ENGLISH: Words = {
  description: "Two packages that put your web app on people's devices.",
  nav: { guide: 'Guide', api: 'API', examples: 'Sample apps', whatsNew: "What's new" },
  picture: {
    pwa: {
      alt: 'Three apps made with okeru on phones: a list of things to do, a household budget and a calendar',
      watch: 'Watch the overview (1 min)',
    },
    webview: { alt: 'A household budget made with okeru, in a window of its own on Linux' },
  },
  descriptions: {
    pwa: 'Makes a web app installable and usable offline, whatever it is built with.',
    webview: 'Makes a built web app a desktop app for macOS, Windows and Linux.',
  },
  important: 'Important',
  footer: 'Released under the MIT License.',
};

export const JAPANESE: Words = {
  description: 'Web アプリをユーザーの端末に届けるための、2 つのパッケージ。',
  nav: {
    guide: 'ガイド',
    api: 'API',
    examples: 'サンプルアプリ',
    whatsNew: '新着情報',
  },
  picture: {
    pwa: {
      alt: 'okeru で作った 3 つのアプリをスマートフォンに表示した画像。ToDo リスト、家計簿、カレンダー',
      watch: '動画で見る（1 分半）',
    },
    webview: { alt: 'okeru で作った家計簿アプリを、Linux の専用ウィンドウで開いた画像' },
  },
  descriptions: {
    pwa: 'どのフレームワークで作った Web アプリも、インストールできて、オフラインでも使えるようにします。',
    webview: 'ビルドした Web アプリを、macOS・Windows・Linux のデスクトップアプリにします。',
  },
  important: '重要',
  footer: 'MIT ライセンスで公開しています。',
};
