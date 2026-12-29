/** 画像と動画は VitePress（Vite）が URL にする */
declare module '*.png' {
  const url: string;
  export default url;
}

declare module '*.mp4' {
  const url: string;
  export default url;
}

/** 型が付いていないパッケージ（japaneseFont.ts が使う分だけ） */
declare module 'subset-font' {
  export default function subsetFont(
    font: Buffer,
    text: string,
    options: {
      targetFormat: 'woff2';
      variationAxes: Record<string, { min: number; max: number }>;
    },
  ): Promise<Buffer<ArrayBuffer>>;
}

/** テーマが読む CSS */
declare module '*.css';
