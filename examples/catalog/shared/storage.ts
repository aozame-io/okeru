/**
 * カタログの中だけの localStorage。カタログとサンプルアプリ（/okeru/demo/）は同じサイトにあるので、本物を使うと、
 * 見本を開いただけで、アプリに残した家計簿などを書き換えてしまう。
 *
 * 部品のファイルには読み込まれたときに localStorage を見るものがあるので、preview の一番上で読む。
 */
const kept = new Map<string, string>();

const memory: Storage = {
  get length() {
    return kept.size;
  },
  key: (at) => [...kept.keys()][at] ?? null,
  getItem: (key) => kept.get(key) ?? null,
  setItem: (key, value) => {
    kept.set(key, String(value));
  },
  removeItem: (key) => {
    kept.delete(key);
  },
  clear: () => {
    kept.clear();
  },
};
Object.defineProperty(globalThis, 'localStorage', { value: memory, configurable: true });
