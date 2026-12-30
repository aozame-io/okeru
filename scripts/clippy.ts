/**
 * `dev-tools rust lint` が見ない所を、同じ決まり（scripts/lint/rust.ts）で検査する。リンクはしないので、どの OS の上でもできる。
 *
 *   bun scripts/clippy.ts others   窓（packages/webview/host）の、Mac と Windows の時だけ使うコード
 *   bun scripts/clippy.ts helper   クレート okeru（packages/webview/rust）の、ヘルパーの側。上の道具は、画面の側（features の page）だけで見る
 *
 * ふだんの CI は Linux の窓しか組み立てない。型の不一致や、無くなった関数は others で見つかる。リンクの失敗と、動きの違いは見つからない
 * （それは window.yml が本物の OS で見る）。
 */
import { join } from 'node:path';

import { LINTS } from './lint/rust';

const HOST = 'packages/webview/host';
const TARGETS = ['x86_64-pc-windows-msvc', 'aarch64-apple-darwin'];

const said = await Bun.file(join('node_modules/@aozame/dev-tools', 'clippy.args')).text();
const rules = [
  ...said.split(/\s+/u).filter((rule) => rule !== ''),
  ...LINTS.map((lint) => `--deny=${lint}`),
];

async function others(): Promise<number> {
  await Bun.$`rustup target add ${TARGETS}`.cwd(HOST);
  const { exitCode } =
    await Bun.$`cargo clippy --all-targets --locked ${TARGETS.flatMap((target) => ['--target', target])} -- ${rules}`
      .cwd(HOST)
      .env({
        ...process.env,
        // Mac 用の部品（objc2-exception-helper）が C のコードを組み立てようとする。検査はリンクしないので、中身は要らない
        CC_aarch64_apple_darwin: 'true',
        AR_aarch64_apple_darwin: 'true',
      })
      .nothrow();
  return exitCode;
}

async function helper(): Promise<number> {
  const { exitCode } =
    await Bun.$`cargo clippy --manifest-path packages/webview/rust/Cargo.toml --workspace --all-targets --locked -- ${rules}`.nothrow();
  return exitCode;
}

const what = process.argv[2];
if (what === 'others') process.exit(await others());
if (what === 'helper') process.exit(await helper());
throw new Error('使い方: bun scripts/clippy.ts <others | helper>');
