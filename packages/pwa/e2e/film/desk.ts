/** 本物のウィンドウを動かすデスクトップ（Linux だけ）の、このサイトでの見た目 */
import { join } from 'node:path';

import { openDesktop, type Desktop } from '@aozame/dev-tools/film';

import type { Locale } from './apps';

const SIZE = { width: 960, height: 600 };

/** `scale` は文字の大きさ。動画では、字が読めるように大きくする */
export const openDesk = async (locale: Locale, size = SIZE, scale = 1.3): Promise<Desktop> =>
  openDesktop({
    size,
    scale,
    locale: locale === 'ja' ? 'ja_JP.UTF-8' : 'C.UTF-8',
    background: ['#ffb496', '#9a3a05'],
    themerc: await Bun.file(join(import.meta.dir, 'desk/themerc')).text(),
    env: { TZ: 'Asia/Tokyo' },
  });
