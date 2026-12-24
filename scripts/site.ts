/** ガイドのサイトを site/.vitepress/dist に書き出す。サンプルアプリのビルド（examples/.site）があれば demo/ に置く */
import { cp, readdir } from 'node:fs/promises';

const OUT = 'site/.vitepress/dist';
const DEMOS = 'examples/.site';

await Bun.$`bunx --bun vitepress build site`;
const demos = await readdir(DEMOS).catch(() => []);
if (demos.length > 0) await cp(DEMOS, `${OUT}/demo`, { recursive: true });
console.warn(`${OUT}: サンプルは ${demos.length === 0 ? '無し' : demos.join('、')}`);
