/** 端末の試験（device.ts）で、Android に保存した大きいファイルを確かめる */
import { LARGE, piece } from './sample/large';

const wanted = ((): string => {
  const whole = new Bun.CryptoHasher('md5');
  Array.from({ length: LARGE }, (_, at) => whole.update(piece(at)));
  return whole.digest('hex');
})();

/** 書いている途中は、まだ違う中身になる */
export async function isLargeSaved(adb: string): Promise<true | undefined> {
  const { stdout } = await Bun.$`${adb} shell md5sum /sdcard/Download/okeru-large.txt`
    .quiet()
    .nothrow();
  return stdout.toString().startsWith(wanted) ? true : undefined;
}

/** アプリのプログラムが、開いてからいちばん多く使ったメモリー */
export async function mostMemory(adb: string, id: string): Promise<string> {
  const found = await Bun.$`${adb} shell pidof ${id}`.quiet().nothrow().text();
  const file = `/proc/${found.trim()}/status`;
  const status = await Bun.$`${adb} shell run-as ${id} cat ${file}`.quiet().nothrow().text();
  return /VmHWM:.*/u.exec(status)?.[0] ?? '分からない';
}
