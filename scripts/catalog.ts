/**
 * サンプルの部品のカタログ（examples/catalog、Soroe）を全部ビルドして、そのまま配れる 1 つのフォルダにまとめる:
 * `mise run catalog:build`。
 *
 *   bun scripts/catalog.ts [出力。無ければ examples/.catalog] [比べる相手のカタログの場所] [比べる相手のブランチ]
 *
 * 直下が hono/jsx のカタログ（入口）。ほかの道具で描くカタログは隣のフォルダに置き、入口のサイドバーにも並ぶ。
 * 比べる相手の場所は、出力から見た相対。渡すと、変わった見本を `?path=/review/` で見くらべられる。
 */
import { join, resolve } from 'node:path';

const FROM = 'examples/catalog';
const FIRST = 'hono';
const OTHERS = ['react', 'preact', 'vue', 'svelte'];

const [to = 'examples/.catalog', before, target] = process.argv.slice(2);
const out = resolve(to);

/** 中のカタログからは、1 つ上がった所から数える */
const compared = (up: string, name: string): string[] =>
  before === undefined || target === undefined
    ? []
    : ['--compare', `${up}${before}/${name}`, '--review', target];

async function build(name: string, folder: string, args: string[]): Promise<void> {
  await Bun.$`bunx --bun soroe build -o ${folder} ${args} --quiet`
    .cwd(join(FROM, name))
    .env({ ...process.env, COMPOSED: 'yes' });
}

// file: の okeru は毎回入れ直されるので、今ビルドしたものの型になる
await Bun.$`bun install --frozen-lockfile`.cwd('examples').quiet();
// 出力のフォルダは soroe build が空にするので、直下のものを先に作る
await build(FIRST, out, compared('', ''));
await Promise.all(OTHERS.map((name) => build(name, join(out, name), compared('../', `${name}/`))));
console.warn(`catalog: ${[FIRST, ...OTHERS].join('、')} を ${to} に書き出した`);
