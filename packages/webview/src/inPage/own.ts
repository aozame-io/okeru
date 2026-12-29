import type { okeru } from '../page/system';
import type { windows } from '../page/windows';

type Own = typeof okeru & typeof windows;

/** The window puts it there (`page.ts`). A browser has none. */
export const own = (): Own | undefined =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 窓が置いたもの。型はこのパッケージの中で合わせてある
  (globalThis as { okeruWindow?: Own }).okeruWindow;
