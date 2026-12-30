/**
 * 窓（packages/webview/host）の Rust のうち、Mac と Windows の時だけ使うコードを、どの OS の上でも検査する: `mise run lint:rust:others`。
 *
 * ふだんの CI は Linux の窓しか組み立てない。型の不一致や、無くなった関数はここで見つかる。リンクの失敗と、動きの違いは見つからない
 * （それは window.yml が本物の OS で見る）。
 */
import { join } from 'node:path';

const HOST = 'packages/webview/host';
const TARGETS = ['x86_64-pc-windows-msvc', 'aarch64-apple-darwin'];

const said = await Bun.file(join('node_modules/@aozame/dev-tools', 'clippy.args')).text();
const rules = said.split(/\s+/u).filter((rule) => rule !== '');

await Bun.$`rustup target add ${TARGETS}`.cwd(HOST);
const { exitCode } =
  await Bun.$`cargo clippy --all-targets ${TARGETS.flatMap((target) => ['--target', target])} -- ${rules}`
    .cwd(HOST)
    .env({
      ...process.env,
      // Mac 用の部品（objc2-exception-helper）が C のコードを組み立てようとする。検査はリンクしないので、中身は要らない
      CC_aarch64_apple_darwin: 'true',
      AR_aarch64_apple_darwin: 'true',
    })
    .nothrow();
process.exit(exitCode);
