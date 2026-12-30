/**
 * Rust の画面を WASM にする、Vite のプラグイン。開発中は、保存するとビルドし直して画面を読み込み直す。間違いは、Vite の赤い画面に出す。
 * Node が入っているパソコンでは Vite が Node で動くので、`Bun.*` は使わない。
 * okeru に同じ仕組みが入ったら、消してそちらを使う。
 */
import { spawn } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

import type { Plugin } from 'vite';

const target = 'wasm32-unknown-unknown';

/** `folder` は、Cargo.toml のあるフォルダー。できた物は、その中の `pkg` に入る */
export function rust(folder: string): Plugin {
  const own = resolve(import.meta.dirname, folder);
  let isDev = false;
  /** 1 回でもビルドできたか。できるまでは、代わりに待つ画面を出す */
  let isReady = false;
  /** 直っていない間違い。開き直した画面にも出す */
  let trouble = '';

  /** 待つ画面にも、進み具合を出す */
  let tell = (_words: string): void => {};

  /** 初めのビルドは長いので、何を組み立てているかを出す */
  const run = async (command: string, ...given: readonly string[]): Promise<void> => {
    const { promise, resolve: ends, reject } = Promise.withResolvers<number | null>();
    const env = { ...process.env, CARGO_TERM_COLOR: 'never' };
    const child = spawn(command, given, { cwd: own, env, stdio: ['ignore', 'ignore', 'pipe'] });
    let said = '';
    let count = 0;
    child.stderr.setEncoding('utf8').on('data', (text: string) => {
      said += text;
      const names = [...text.matchAll(/^ +Compiling (?<name>\S+)/gmu)];
      count += names.length;
      const last = names.at(-1)?.groups?.['name'];
      if (isReady || last === undefined) return;
      const words = `${String(count)} 個目: ${last}`;
      // 端末なら、同じ行を書き換える
      if (process.stderr.isTTY) process.stderr.write(`\r\u001B[Krust: ${words}`);
      else console.warn(`rust: ${words}`);
      tell(words);
    });
    child.once('error', reject).once('close', ends);
    const code = await promise.catch((error: unknown) => {
      throw new Error(
        `${command} を始められません。Rust を入れて（https://rustup.rs）、もう一度始めてください`,
        { cause: error },
      );
    });
    if (count > 0 && !isReady && process.stderr.isTTY) process.stderr.write('\n');
    if (code !== 0) throw new Error(said.replaceAll(/^ +(?:Compiling|Checking) .*\n/gmu, ''));
  };
  const read = (path: string): Promise<string> => readFile(join(own, path), 'utf8');

  /** Cargo.lock の wasm-bindgen と同じ版の道具。違う版では動かないので、このフォルダーに入れる */
  const tool = async (): Promise<string> => {
    const lock = await read('Cargo.lock');
    const version = /name = "wasm-bindgen"\nversion = "(?<version>[^"]+)"/u.exec(lock)?.groups?.[
      'version'
    ];
    if (version === undefined) throw new Error('Cargo.lock に wasm-bindgen がありません');
    const root = join(own, 'target/tools', version);
    const made = join(
      root,
      'bin',
      process.platform === 'win32' ? 'wasm-bindgen.exe' : 'wasm-bindgen',
    );
    try {
      await access(made);
    } catch {
      console.warn(`rust: wasm-bindgen ${version} を入れています（初めの 1 回だけ。2 分ほど）`);
      const which = ['wasm-bindgen-cli', '--version', version, '--locked', '--root', root];
      await run('cargo', 'install', ...which);
    }
    return made;
  };

  const name = async (): Promise<string> =>
    /^name = "(?<name>[^"]+)"/mu.exec(await read('Cargo.toml'))?.groups?.['name'] ?? '';

  const make = async (): Promise<void> => {
    const from = performance.now();
    if (!isReady) {
      console.warn('rust: ビルドしています（初めは数分かかります）');
      await run('rustup', 'target', 'add', target);
    }
    await run('cargo', 'build', '--locked', '--target', target, ...(isDev ? [] : ['--release']));
    const made = `target/${target}/${isDev ? 'debug' : 'release'}/${await name()}.wasm`;
    await run(await tool(), made, '--target', 'web', '--no-typescript', '--out-dir', 'pkg');
    isReady = true;
    console.warn(`rust: ${((performance.now() - from) / 1000).toFixed(1)} 秒でビルドしました`);
  };

  return {
    name: 'rust',
    enforce: 'pre',
    configResolved({ command }) {
      isDev = command === 'serve';
    },
    config: () => ({
      server: { watch: { ignored: [`${own}/target/**`, `${own}/pkg/**`] } },
      // まだ無いファイルを先に調べて、間違いと言わないように
      optimizeDeps: { noDiscovery: true },
    }),
    async buildStart() {
      if (!isDev) await make();
    },
    async resolveId(id) {
      // まだ無いファイルなので、Vite には見つけられない
      return isDev && id === `/${folder}/pkg/${await name()}.js`
        ? resolve(own, '..', `.${id}`)
        : null;
    },
    load(id) {
      if (isReady || !isDev || !id.startsWith(join(own, 'pkg'))) return null;
      const words =
        trouble === ''
          ? 'Rust をビルドしています。初めは数分かかります。終わると、ここにアプリが出ます。'
          : 'Rust をビルドできませんでした。直して保存すると、ここにアプリが出ます。';
      return `
        const say = (more) => { document.body.textContent = ${JSON.stringify(words)} + more; };
        import.meta.hot?.on('rust:progress', (more) => say('（' + more + '）'));
        export default () => say('');
      `;
    },
    configureServer(server) {
      const show = (): void => {
        const err = { message: trouble, stack: '', plugin: 'rust' };
        if (trouble !== '') server.ws.send({ type: 'error', err });
      };
      const reload = (): void => {
        server.moduleGraph.invalidateAll();
        server.ws.send({ type: 'full-reload' });
      };
      tell = (words) => {
        server.ws.send('rust:progress', words);
      };
      server.ws.on('connection', show);
      let running: Promise<void> | undefined;
      let isLate = false;
      const again = async (): Promise<void> => {
        isLate = false;
        try {
          await make();
          trouble = '';
          reload();
        } catch (error) {
          trouble = error instanceof Error ? error.message : String(error);
          console.error(trouble);
          // 待つ画面の言葉も変える。間違いは、つながり直したときに出る
          if (isReady) show();
          else reload();
        }
        // ビルドの間にまた保存されていたら、もう一度
        if (isLate) await again();
      };
      const start = (): void => {
        running ??= again().finally(() => {
          running = undefined;
        });
      };
      server.watcher.on('all', (_, path) => {
        if (!path.startsWith(own + sep) || !/\.(?:rs|toml|lock)$/u.test(path)) return;
        isLate = true;
        start();
      });
      start();
    },
  };
}
