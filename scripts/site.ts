/** ガイドのサイトを site/dist に書き出す。サンプルアプリ（examples/.site）とカタログ（examples/.catalog）のビルドがあれば、demo/ と catalog/ に置く */
import { cp, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { buildSite } from '../site/build';
import { CATALOG_DIR, DEMO_DIR } from '../site/meta';

const EXTRAS = { [DEMO_DIR]: 'examples/.site', [CATALOG_DIR]: 'examples/.catalog' };

const out = await buildSite();
const placed = await Promise.all(
  Object.entries(EXTRAS).map(async ([to, from]) => {
    const found = await readdir(from).catch(() => []);
    if (found.length === 0) return `${to} は無し`;
    await cp(from, join(out, to), { recursive: true });
    return `${to} あり`;
  }),
);
console.warn(`${out}: ${placed.join('、')}`);
