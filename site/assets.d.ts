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
