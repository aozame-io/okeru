/** The width and height a picture really has, for PNG, JPEG and WebP. */
export function sizeOf(bytes: Uint8Array): { width: number; height: number } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (at: number, length: number): string =>
    String.fromCodePoint(...bytes.subarray(at, at + length));
  if (bytes.length >= 24 && text(1, 3) === 'PNG') {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes.length >= 30 && text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP')
    return webp(view, text(12, 4));
  if (bytes.length >= 4 && view.getUint16(0) === 0xff_d8) return jpeg(view);
  return undefined;
}

function webp(view: DataView, kind: string): { width: number; height: number } | undefined {
  if (kind === 'VP8X') {
    const read = (at: number): number =>
      1 + view.getUint16(at, true) + (view.getUint8(at + 2) << 16);
    return { width: read(24), height: read(27) };
  }
  if (kind === 'VP8L') {
    const bits = view.getUint32(21, true);
    return { width: 1 + (bits & 0x3f_ff), height: 1 + ((bits >> 14) & 0x3f_ff) };
  }
  if (kind === 'VP8 ') {
    return {
      width: view.getUint16(26, true) & 0x3f_ff,
      height: view.getUint16(28, true) & 0x3f_ff,
    };
  }
  return undefined;
}

function jpeg(view: DataView): { width: number; height: number } | undefined {
  let at = 2;
  // oxlint-disable-next-line no-restricted-syntax -- each part says where the next one starts
  while (at + 9 < view.byteLength) {
    const marker = view.getUint8(at + 1);
    // SOF0 to SOF15 hold the size; C4, C8 and CC are other things
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
    }
    at += 2 + view.getUint16(at + 2);
  }
  return undefined;
}
