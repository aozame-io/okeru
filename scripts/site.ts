/** ガイドのサイトを site/dist に書き出す。サンプルアプリのビルド（examples/.site）があれば demo/ に置く */
import { cp, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { buildSite } from '../site/build';
import { DEMO_DIR } from '../site/meta';

const DEMOS = 'examples/.site';

const out = await buildSite();
const demos = await readdir(DEMOS).catch(() => []);
if (demos.length > 0) await cp(DEMOS, join(out, DEMO_DIR), { recursive: true });
console.warn(`${out}: サンプルは ${demos.length === 0 ? '無し' : demos.join('、')}`);
