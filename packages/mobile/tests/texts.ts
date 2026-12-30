/** 端末の試験（device.ts）で開くアプリに入れる、文字だけのファイル */
export const TEXTS: Readonly<Record<string, string>> = {
  'manifest.webmanifest': JSON.stringify({
    name: `The app's "sample" & more`,
    short_name: "あ's & <okeru>",
    background_color: '#0b3d2e',
    lang: 'ja',
    name_localized: { en: 'Sample', 'zh-Hant': '範例' },
    icons: [{ src: 'icon.png', sizes: '512x512', type: 'image/png' }],
  }),
  '_app/main.js.gz': 'packed',
  '_app/あ b.txt': 'a file',
  '.well-known/a.json': '{}',
  'in/index.html': 'inner',
  'about.html':
    '<!doctype html><html><head><script type="module" src="/_app/main.js"></script></head><body></body></html>',
  'numbers.txt': '0123456789',
};
