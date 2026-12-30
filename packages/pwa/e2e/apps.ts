/**
 * 本物のアプリ（e2e/apps）を、npm から入れた使う側と同じ形でビルドする。okeru は dist を node_modules に置く。
 * 版は各アプリの package.json に直指定で書く。
 */
import { cp, mkdir, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';

import { manifest, png, serve } from './site';

const ROOT = join(import.meta.dir, '..');
const OUT = join(import.meta.dir, '.out');
const ENV = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: '1',
  NUXT_TELEMETRY_DISABLED: '1',
  ASTRO_TELEMETRY_DISABLED: '1',
};

const share_target = {
  action: './',
  method: 'POST',
  enctype: 'multipart/form-data',
  params: { text: 'words', files: [{ name: 'pictures', accept: 'image/*' }] },
};
const OFFLINE = '<!doctype html><html><head></head><body><h1>offline page</h1></body></html>';

/** 設定ファイルが、どのつなぎ方でも読まれるかを見る印 */
export const LEFT_ALONE = '/left-alone/*';
const configOf = ({ wasm = [] }: App): string => `import { defineConfig } from '@okeru/pwa/config';
export default defineConfig({ wasm: ${JSON.stringify(wasm)}, pwa: { ignore: ['${LEFT_ALONE}'] } });
`;

type Env = Record<string, string>;
export type App = {
  name: string;
  /** e2e/apps の中のフォルダ */
  from: string;
  /** アイコンと manifest を置くフォルダ */
  assets: string;
  /** 画像 1 枚だけを assets に置く。manifest とアイコンは okeru が作る */
  icon?: true;
  /** 名前だけの manifest は自分で置く。SvelteKit は、つながっているファイルがビルドの途中で無いと止まる */
  named?: true;
  /** ビルドの命令。順に走る */
  build: readonly (readonly string[])[];
  env?: Env;
  /** 静的に配るフォルダ */
  folder?: string;
  /** 配るときの場所（既定は /） */
  base?: string;
  /** ファイルに無いアドレスで配るページ。1 ページのアプリで、公開先に設定するもの */
  every?: string;
  /** 静的でないとき、サーバーを起こす命令。ポートは PORT で渡す */
  server?: readonly string[];
  /** ほかのアプリからの共有を受け取るもの */
  share?: true;
  /** 画面のために Rust で書いたフォルダ */
  wasm?: readonly string[];
  /** ほかに書き足すファイル */
  files?: Readonly<Record<string, string>>;
  /** つながらないときに専用のページ（offline.html）が出るもの */
  offline?: true;
};
/** Rust で書いたものを使うアプリ。初めは、道具（wasm-bindgen）のビルドを待つ */
export const RUST: App = {
  name: 'rust',
  from: 'rust',
  assets: 'public',
  icon: true,
  wasm: ['words', 'lines'],
  build: [[process.execPath, '--bun', 'x', '--no-install', 'vite', 'build']],
  // 試すだけの道具なので、速さより早くできることを取る
  env: { CARGO_PROFILE_RELEASE_OPT_LEVEL: '0' },
  folder: 'dist',
};
export type Running = { url: string; stop: () => Promise<void> };

/** コマンドを動かし、書いたものを返す */
export async function output(
  command: readonly string[],
  cwd: string,
  env: Env = {},
): Promise<string> {
  const child = Bun.spawn([...command], {
    cwd,
    env: { ...ENV, ...env },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [out, error, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code !== 0) throw new Error(`${command.join(' ')} (${cwd}) failed\n${out}\n${error}`);
  return out;
}

/** アプリを写す先 */
export const folderOf = ({ name }: App): string => join(OUT, name.replaceAll(/\W+/gu, '-'));

/** アプリを写し、依存と okeru を入れてビルドする。返すのは写した先 */
export async function buildApp(app: App): Promise<string> {
  const cwd = folderOf(app);
  await rm(cwd, { recursive: true, force: true });
  await cp(join(import.meta.dir, 'apps', app.from), cwd, { recursive: true });
  const assets = join(cwd, app.assets);
  await mkdir(assets, { recursive: true });
  await Promise.all([
    Bun.write(join(cwd, 'okeru.config.ts'), configOf(app)),
    ...(app.icon === true
      ? [Bun.write(join(assets, 'icon.png'), png(1024))]
      : [
          ...[192, 512].map((size) =>
            Bun.write(join(assets, `icon-${String(size)}.png`), png(size)),
          ),
          Bun.write(
            join(assets, 'manifest.webmanifest'),
            JSON.stringify(app.share === true ? { ...manifest, share_target } : manifest),
          ),
        ]),
    ...(app.named === true
      ? [Bun.write(join(assets, 'manifest.webmanifest'), JSON.stringify({ name: 'Test' }))]
      : []),
    ...Object.entries(app.files ?? {}).map(([name, body]) => Bun.write(join(cwd, name), body)),
    ...(app.offline === true ? [Bun.write(join(assets, 'offline.html'), OFFLINE)] : []),
  ]);
  // 上のフォルダの bunfig.toml と workspace に引きずられないよう、ここだけの依存として入れる
  await output([process.execPath, 'install', '--no-save'], cwd);
  await cp(join(ROOT, 'dist'), join(cwd, 'node_modules/@okeru/pwa/dist'), { recursive: true });
  await cp(join(ROOT, 'package.json'), join(cwd, 'node_modules/@okeru/pwa/package.json'));
  // oxlint-disable-next-line no-restricted-syntax -- 前のコマンドが終わってから、次を動かす
  for (const command of app.build) await output(command, cwd, app.env);
  return cwd;
}

async function freePort(): Promise<number> {
  const socket = createServer();
  await new Promise<void>((resolve) => {
    socket.listen(0, '127.0.0.1', resolve);
  });
  const address = socket.address();
  await new Promise((resolve) => {
    socket.close(resolve);
  });
  if (address === null || typeof address === 'string') throw new Error('no port');
  return address.port;
}

/** ビルドしたアプリを配る。stop() のあとは、つながらない。`at` は、前のものと同じポートで配り直すとき */
export async function start(app: App, cwd: string, at?: string): Promise<Running> {
  if (app.server === undefined) {
    const folder = join(cwd, app.folder ?? 'dist');
    const site = await serve(folder, app.base);
    if (app.every !== undefined) {
      const page = await Bun.file(join(folder, app.every)).text();
      site.server = (path) => (path.includes('.') ? undefined : page);
    }
    return {
      url: new URL(app.base ?? '/', site.url).href,
      stop: () => {
        site.close();
        return Promise.resolve();
      },
    };
  }
  const port = at ?? String(await freePort());
  const child = Bun.spawn([...app.server], {
    cwd,
    env: { ...ENV, ...app.env, PORT: port },
    stdout: 'ignore',
    stderr: 'inherit',
  });
  const url = `http://localhost:${port}/`;
  // oxlint-disable-next-line no-restricted-syntax -- サーバーが立ち上がるまで、間を空けて見に行く
  for (let tries = 0; ; tries += 1) {
    try {
      await fetch(url);
      break;
    } catch (error) {
      // Rust は、サーバーが立ち上がる前に組み立てる
      if (tries === (app.wasm === undefined ? 100 : 3000)) throw error;
      await Bun.sleep(100);
    }
  }
  return {
    url,
    stop: async () => {
      // SvelteKit のサーバーは、ふつうに止めるとブラウザの接続が切れるのを待ち続ける
      child.kill('SIGKILL');
      await child.exited;
    },
  };
}
