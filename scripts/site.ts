/** ガイドのサイトを site/.vitepress/dist に書き出す。サンプルアプリのビルド（examples/.site）があれば demo/ に置く */
import { cp, readdir } from 'node:fs/promises';

import pwa from '../packages/pwa/package.json';
import webview from '../packages/webview/package.json';
import { writeJapaneseFont } from '../site/japaneseFont';
import { writeLlms } from '../site/llms';
import { DEMO_DIR } from '../site/meta';
import { writeMoved } from '../site/moved';

const OUT = 'site/.vitepress/dist';
const DEMOS = 'examples/.site';

await Bun.$`bunx --bun vitepress build site`;
await writeJapaneseFont('.', OUT);
await writeMoved(OUT);
await writeLlms(OUT, { pwa: pwa.version, webview: webview.version });
const demos = await readdir(DEMOS).catch(() => []);
if (demos.length > 0) await cp(DEMOS, `${OUT}/${DEMO_DIR}`, { recursive: true });
console.warn(`${OUT}: サンプルは ${demos.length === 0 ? '無し' : demos.join('、')}`);
