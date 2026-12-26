/** 試験用の wasm */

/** `number`（0〜63）を返す関数 run だけの wasm。使わない区画を足して `size` バイトほどにする */
export function wasm(number: number, size = 0): Uint8Array {
  const code = [
    [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00],
    // 型: () => i32
    [0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7f],
    // 関数
    [0x03, 0x02, 0x01, 0x00],
    // 名前: run
    [0x07, 0x07, 0x01, 0x03, 0x72, 0x75, 0x6e, 0x00, 0x00],
    // 中身: i32.const number
    [0x0a, 0x06, 0x01, 0x04, 0x00, 0x41, number, 0x0b],
  ].flat();
  if (size === 0) return Uint8Array.from(code);
  // 区画の大きさは、いつも 5 バイトの LEB128 で書く
  const long = [0, 7, 14, 21, 28].map((by) => ((size >>> by) & 0x7f) | (by === 28 ? 0 : 0x80));
  return Buffer.concat([Uint8Array.from([...code, 0x00, ...long]), Buffer.alloc(size)]);
}
