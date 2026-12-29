/** コードの英字の書体（Najimu Mono。中身は Geist Mono、SIL OFL 1.1）。紹介の動画が使う */
export const readCodeFont = (): Promise<Uint8Array> =>
  Bun.file(new URL(import.meta.resolve('@najimu/theme/fonts/najimu-mono.woff2'))).bytes();
