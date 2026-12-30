/** 大きいファイルの中身。画面（main.ts）が保存し、このパソコン（../device.ts）が確かめる */
const MB = 1024 * 1024;
/** 1 MB のかけらの数 */
export const LARGE = 96;
export const piece = (at: number): string => `${String(at)} `.repeat(MB).slice(0, MB);
