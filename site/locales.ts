/** サイトの言葉。設定（docs.config.ts）と、ブラウザでも動く絵（picture.tsx）の両方が読むので、値だけを書く */
export type Guide = 'pwa' | 'webview' | 'mobile';
export const NAMES: readonly Guide[] = ['pwa', 'webview', 'mobile'];
/** 動画のあるガイド */
type Filmed = Exclude<Guide, 'mobile'>;

type Words = {
  /** 検索エンジンと llms.txt に出る説明 */
  description: string;
  /** 上のバー */
  nav: { guide: string; api: string; examples: string; whatsNew: string };
  /** パッケージのトップページの絵。`watch` を押すと、紹介の動画になる */
  picture: { pwa: { alt: string; watch: string }; webview: { alt: string; watch: string } };
  /** okeru.config.ts のページの動画。読み上げソフトが読む名前 */
  settingsFilm: Record<Filmed, string>;
  /** パッケージごとの説明 */
  descriptions: Record<Guide, string>;
  footer: string;
};

export const ENGLISH: Words = {
  description: "Three packages that put your web app on people's devices.",
  nav: { guide: 'Guide', api: 'API', examples: 'Sample apps', whatsNew: "What's new" },
  picture: {
    pwa: {
      alt: 'Three apps made with okeru on phones: a list of things to do, a household budget and a calendar',
      watch: 'Watch the overview (1 min)',
    },
    webview: {
      alt: 'A household budget made with okeru, in a window of its own on Linux',
      watch: 'Watch the overview (1 min)',
    },
  },
  settingsFilm: {
    pwa: 'Video: the settings of @okeru/pwa',
    webview: 'Video: the settings of @okeru/webview',
  },
  descriptions: {
    pwa: 'Makes a web app installable and usable offline, whatever it is built with.',
    webview: 'Makes a built web app a desktop app for macOS, Windows and Linux.',
    mobile: 'Makes a built web app an app for iPhone, iPad and Android.',
  },
  footer: 'Released under the MIT License.',
};

export const JAPANESE: Words = {
  description: 'Web アプリをユーザーの端末に届けるための、3 つのパッケージ。',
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
    webview: {
      alt: 'okeru で作った家計簿アプリを、Linux の専用ウィンドウで開いた画像',
      watch: '動画で見る（2 分弱）',
    },
  },
  settingsFilm: {
    pwa: '動画: @okeru/pwa の設定のしかた',
    webview: '動画: @okeru/webview の設定のしかた',
  },
  descriptions: {
    pwa: 'どのフレームワークで作った Web アプリも、インストールできて、オフラインでも使えるようにします。',
    webview: 'ビルドした Web アプリを、macOS・Windows・Linux のデスクトップアプリにします。',
    mobile: 'ビルドした Web アプリを、iPhone・iPad・Android のアプリにします。',
  },
  footer: 'MIT ライセンスで公開しています。',
};
