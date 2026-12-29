/**
 * アプリを作るのにかかる時間を比べる: `bun bench/tauri/time.ts <template|cargo|small|electron> [最初から作る回数] [作り直す回数]`。
 * どちらも npm の版を CLI で動かし、画面のフォルダーからインストーラーができるまでを測る。先に bench/tauri/npm で `bun ci`。
 * small は Tauri の公式の小さくする設定、template は create-tauri-app が最初から書く設定、cargo は何も書かないときの Cargo の決まり。electron は Tauri の代わりに Electron を測る。
 */
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { electron } from './electron';
import { bare, makePages, OUT, page, sizeOf } from './pages';

const OWN = import.meta.dir;
const MODULES = join(OWN, 'npm/node_modules');
const RUST = '1.100.1';
const [kind = 'small', cold = '3', again = '5'] = process.argv.slice(2);
/** src-tauri/Cargo.toml は小さくする設定なので、ほかはここで戻す。template との違いは opt-level だけ */
const PROFILES: Record<string, Record<string, string>> = {
  small: {},
  template: { CARGO_PROFILE_RELEASE_OPT_LEVEL: '3' },
  cargo: {
    CARGO_PROFILE_RELEASE_OPT_LEVEL: '3',
    CARGO_PROFILE_RELEASE_STRIP: 'none',
    CARGO_PROFILE_RELEASE_LTO: 'false',
    CARGO_PROFILE_RELEASE_PANIC: 'unwind',
    CARGO_PROFILE_RELEASE_CODEGEN_UNITS: '16',
  },
};
const profile = PROFILES[kind] ?? {};
type Env = Record<string, string>;
async function timed(cwd: string, env: Env, ...commands: string[][]): Promise<number> {
  const start = performance.now();
  // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ順に測る
  for (const command of commands) {
    const did = await Bun.$`${command}`
      .cwd(cwd)
      .env({ ...process.env, ...env })
      .nothrow()
      .quiet();
    if (did.exitCode !== 0) throw new Error(`${command.join(' ')}\n${did.stderr.toString()}`);
  }
  return performance.now() - start;
}
/** Mac の hdiutil は、CI でたまに「Resource busy」で落ちる。okeru は中でやり直すので、ほかも落ちたら測り直す */
async function retried(task: () => Promise<number>, left = 3): Promise<number> {
  try {
    return await task();
  } catch (error) {
    if (left === 0 || !String(error).includes('hdiutil')) throw error;
    console.warn('retried:', String(error).slice(-200));
    return retried(task, left - 1);
  }
}
/** 決めた回数だけ、順に測る */
async function several(times: number, task: (at: number) => Promise<number>): Promise<number[]> {
  const found: number[] = [];
  // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ順に測る
  for (let at = 0; at < times; at += 1) found.push(await retried(() => task(at)));
  return found;
}

/** CI では、Tauri は Finder での .dmg の配置を飛ばす。okeru は飛ばさないので、手元のパソコンと同じ形にそろえる */
const DISK = { TAURI_BUNDLER_DMG_IGNORE_CI: 'true' };
const target = join(OUT, 'time-target');
const bundles =
  { darwin: 'app,dmg', win32: 'nsis', linux: 'deb' }[process.platform as string] ?? '';
const tauri = (from: string): Promise<number> =>
  timed(OWN, { ...DISK, CARGO_TARGET_DIR: target, RUSTUP_TOOLCHAIN: RUST, ...profile }, [
    process.execPath,
    join(MODULES, '@tauri-apps/cli/tauri.js'),
    'build',
    '--bundles',
    bundles,
    '--config',
    JSON.stringify({ build: { frontendDist: `../out/${basename(from)}` } }),
  ]);
const app = join(OUT, 'time-okeru');
/** インストーラーの前の、アプリができるまで */
const apps: number[] = [];
const okeru = async (from: string): Promise<number> => {
  const cli = [process.execPath, join(MODULES, '@okeru/webview/dist/cli.js')];
  // Tauri と Electron は、言わなければ動いている機械の種類だけ。okeru も Apple シリコン用だけにそろえる
  const only = process.platform === 'darwin' ? ['--mac', 'arm64'] : [];
  const args = [...only, '--id', 'io.example.time', '--app-version', '1.0.0', '--out', app];
  const ms = await timed(OWN, {}, [...cli, from, ...args]);
  apps.push(ms);
  return ms + (await timed(OWN, {}, [...cli, 'installer', app, '--out', `${app}-installer`]));
};
/** 比べる相手 */
const other = async (from: string): Promise<number> => {
  if (kind !== 'electron') return tauri(from);
  const start = performance.now();
  await electron(from, 'time-electron');
  return performance.now() - start;
};
const forget = async (): Promise<void> => {
  await Promise.all(
    [target, app, `${app}-installer`, join(OUT, 'time-electron')].map((path) =>
      rm(path, { recursive: true, force: true }),
    ),
  );
};
/** 画面を 1 行だけ変える。何も変えないと、Cargo は何もしない */
const change = async (from: string, at: number): Promise<void> => {
  const path = join(from, 'index.html');
  const text = await Bun.file(path).text();
  await Bun.write(path, `${text.replace(/<!--.*-->$/u, '')}<!--${String(at)}-->`);
};

/** Electron だけは、取得と最初のインストーラーまでをまとめて測る */
async function fetchedElectron(): Promise<{ ms: number; bytes: number }> {
  const root = await mkdtemp(join(tmpdir(), 'bench-'));
  const modules = join(OWN, 'electron/node_modules');
  const env = {
    BUN_INSTALL_CACHE_DIR: join(root, 'bun'),
    ELECTRON_CACHE: join(root, 'electron'),
    electron_config_cache: join(root, 'electron'),
    ELECTRON_BUILDER_CACHE: join(root, 'builder'),
  };
  await Promise.all([forget(), rm(modules, { recursive: true, force: true })]);
  const start = performance.now();
  await timed(join(OWN, 'electron'), env, [process.execPath, 'ci']);
  // Electron と、包む道具の部品は、最初に包むときに取ってくる
  await electron(page, 'time-electron', env);
  const ms = performance.now() - start;
  const parts = [modules, env.ELECTRON_CACHE, env.ELECTRON_BUILDER_CACHE];
  const sizes = await Promise.all(parts.map((path) => sizeOf(path).catch(() => 0)));
  await rm(root, { recursive: true, force: true });
  return { ms, bytes: sizes.reduce((all, one) => all + one, 0) };
}
/** 何も入っていないパソコンで、要るものを取ってくる。Rust のほかに要るもの（MSVC・Xcode・WebKitGTK）は入れていない */
async function fetched(name: 'okeru' | 'tauri'): Promise<{ ms: number; bytes: number }> {
  const root = await mkdtemp(join(tmpdir(), 'bench-'));
  const work = join(root, 'work');
  await mkdir(work);
  await Bun.write(join(work, 'package.json'), '{}');
  const env = {
    BUN_INSTALL_CACHE_DIR: join(root, 'bun'),
    RUSTUP_HOME: join(root, 'rustup'),
    CARGO_HOME: join(root, 'cargo'),
    RUSTUP_TOOLCHAIN: RUST,
  };
  const { dependencies } = (await Bun.file(join(OWN, 'npm/package.json')).json()) as {
    dependencies: Record<string, string>;
  };
  const own = name === 'okeru' ? '@okeru/webview' : '@tauri-apps/cli';
  const manifest = join(OWN, 'src-tauri/Cargo.toml');
  const host = /^host: (.*)$/mu.exec(await Bun.$`rustc -vV`.text())?.[1] ?? '';
  const rust = [
    ['rustup', 'toolchain', 'install', RUST, '--profile', 'minimal', '--no-self-update'],
    ['cargo', 'fetch', '--locked', '--target', host, '--manifest-path', manifest],
  ];
  const ms = await timed(
    work,
    env,
    [process.execPath, 'add', `${own}@${dependencies[own] ?? ''}`],
    ...(name === 'tauri' ? rust : []),
  );
  // bun のキャッシュと node_modules は同じものなので、片方だけ数える
  const parts = [join(work, 'node_modules'), env.RUSTUP_HOME, env.CARGO_HOME];
  const sizes = await Promise.all(parts.map((path) => sizeOf(path).catch(() => 0)));
  await rm(root, { recursive: true, force: true });
  return { ms, bytes: sizes.reduce((all, one) => all + one, 0) };
}

const installerIn = async (folder: string, where = '**/'): Promise<string> => {
  const [found = ''] = await Array.fromAsync(
    new Bun.Glob(`${where}*.{deb,dmg,exe}`).scan({ cwd: folder, absolute: true }),
  );
  return found;
};
/** できたインストーラーで本当に入れて（Linux は開いて）、増えた分を数える */
async function installed(): Promise<Record<string, number>> {
  const files = {
    okeru: await installerIn(`${app}-installer`),
    other:
      kind === 'electron'
        ? await installerIn(join(OUT, 'time-electron'), '')
        : await installerIn(join(target, 'release/bundle')),
  };
  const place = async (name: 'okeru' | 'other'): Promise<string> => {
    if (process.platform === 'darwin')
      return name === 'okeru'
        ? app
        : kind === 'electron'
          ? join(OUT, 'time-electron/mac-arm64/bench-electron.app')
          : join(target, 'release/bundle/macos/bench-tauri.app');
    if (process.platform === 'linux') {
      const to = join(OUT, `time-${name}-placed`);
      await rm(to, { recursive: true, force: true });
      await Bun.$`dpkg-deb -x ${files[name]} ${to}`;
      return to;
    }
    const local = process.env['LOCALAPPDATA'] ?? '';
    const to =
      name === 'okeru'
        ? join(local, 'Programs/io.example.time')
        : join(local, kind === 'electron' ? 'Programs/bench-electron' : 'bench-tauri');
    // 前の画面のファイルを残さない
    await rm(to, { recursive: true, force: true });
    await Bun.$`${files[name]} /S`.quiet();
    return to;
  };
  return {
    okeruInstaller: await sizeOf(files.okeru),
    otherInstaller: await sizeOf(files.other),
    okeruInstalled: await sizeOf(await place('okeru')),
    otherInstalled: await sizeOf(await place('other')),
  };
}

await makePages();
await Bun.$`${process.execPath} ${join(MODULES, '@tauri-apps/cli/tauri.js')} icon ${join(OWN, 'page/icon.png')}`
  .cwd(OWN)
  .quiet();
const COLD = Number(cold);
const AGAIN = Number(again);
const result: Record<string, unknown> = { kind, platform: process.platform };
const say = (name: string, found: unknown): void => {
  result[name] = found;
  console.warn(name, JSON.stringify(found));
};
if (kind === 'electron')
  say('fetch and first', await several(COLD, async () => (await fetchedElectron()).ms));
if (kind === 'electron') say('fetch electron', await fetchedElectron());
if (kind === 'small') {
  const each: Record<string, unknown[]> = { okeru: [], tauri: [] };
  // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ順に測る
  for (let at = 0; at < COLD; at += 1) {
    each['okeru']?.push(await fetched('okeru'));
    each['tauri']?.push(await fetched('tauri'));
  }
  say('fetch', each);
}
await Bun.$`cargo fetch --locked --manifest-path ${join(OWN, 'src-tauri/Cargo.toml')}`
  .env({ ...process.env, RUSTUP_TOOLCHAIN: RUST })
  .quiet();
const first = async (task: () => Promise<number>): Promise<number> => {
  await forget();
  return task();
};
say('first okeru', await several(COLD, () => first(() => okeru(page))));
say('first other', await several(COLD, () => first(() => other(page))));
if (kind !== 'electron') say('target bytes', await sizeOf(target));
// oxlint-disable-next-line no-restricted-syntax -- 1 つずつ順に測る
for (const [name, from] of [
  ['page', page],
  ['bare', bare],
] as const) {
  // 画面を替えた 1 回めは捨てる
  await okeru(from);
  await retried(() => other(from));
  const both: Record<string, number[]> = { okeru: [], other: [] };
  // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ順に測る
  for (let at = 0; at < AGAIN; at += 1) {
    await change(from, at);
    both['okeru']?.push(await okeru(from));
    both['other']?.push(await retried(() => other(from)));
  }
  say(`again ${name}`, both);
  say(`sizes ${name}`, await installed());
}
say('okeru apps', apps);
await Bun.write(join(OUT, `time-${kind}.json`), JSON.stringify(result, null, 2));
