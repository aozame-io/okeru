/**
 * 本物の窓の試験（`list.ts`）を、1 つずつ動かす: `mise run test:window -- [名前…]`。
 *
 *   名前なし           このパソコンを変えないものを全部
 *   --half <前半|後半>  CI の 1 台の分。どちらでもない言葉なら全部
 *
 * 1 つ落ちても、残りを動かしてから落ちる。画面の無い Linux では、試験ごとに新しい画面（xvfb-run）を出す。
 */
import { appendFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { type Trial, TRIALS } from './list';

const ROOT = resolve(import.meta.dir, '../../..');
const { platform, env } = process;
const isCi = env['CI'] !== undefined;

const given = process.argv.slice(2);
const half = given[0] === '--half' ? given[1] : undefined;
const names = half === undefined ? given : [];
const unknown = names.filter((name) => !TRIALS.some((trial) => trial.name === name));
if (unknown.length > 0) {
  console.error(`${unknown.join('・')} という試験は無い。あるのは:`);
  TRIALS.forEach(({ name, what }) => {
    console.error(`  ${name.padEnd(10)}${what}`);
  });
  process.exit(1);
}

function isWanted(trial: Trial): boolean {
  if (names.length > 0) return names.includes(trial.name);
  if (trial.only !== undefined && trial.only !== platform) return false;
  if (half === undefined) return trial.isChanging !== true;
  const other = half === '前半' ? '後半' : half === '後半' ? '前半' : undefined;
  return trial.half === undefined || trial.half !== other;
}

const isBlind = platform === 'linux' && env['DISPLAY'] === undefined;
const screen = isBlind ? ['xvfb-run', '--auto-servernum'] : [];
const run = async (...command: string[]): Promise<boolean> =>
  (await Bun.spawn(command, { cwd: ROOT, stdio: ['inherit', 'inherit', 'inherit'] }).exited) === 0;

const told: { trial: Trial; isRight: boolean; seconds: number }[] = [];
// oxlint-disable-next-line no-restricted-syntax -- 1 つずつ。同じ画面とマウスを使う
for (const trial of TRIALS.filter(isWanted)) {
  console.log(`${isCi ? '::group::' : ''}${trial.name}: ${trial.what}`);
  const begun = performance.now();
  const needs = isCi ? trial.needs?.[platform] : undefined;
  const isRight =
    (needs === undefined || (await run(...needs))) &&
    (await run(...screen, process.execPath, join(import.meta.dir, `${trial.name}.ts`)));
  told.push({ trial, isRight, seconds: (performance.now() - begun) / 1000 });
  if (isCi) console.log('::endgroup::');
  if (!isRight) console.log(`${isCi ? '::error::' : ''}落ちた: ${trial.name}（${trial.what}）`);
}

const lines = told.map(
  ({ trial, isRight, seconds }) =>
    `| ${isRight ? '○' : '×'} | ${trial.name} | ${seconds.toFixed(0)} 秒 | ${trial.what} |`,
);
const table = ['|  | 試験 | 時間 | 何を見るか |', '| - | - | - | - |', ...lines, ''].join('\n');
console.log(table);
const summary = env['GITHUB_STEP_SUMMARY'];
if (summary !== undefined) await appendFile(summary, table);
if (told.length === 0 || told.some(({ isRight }) => !isRight)) process.exit(1);
