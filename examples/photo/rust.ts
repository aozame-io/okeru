/**
 * Rust の画面を WASM にする、Vite のプラグイン。開発中は、保存するとビルドし直して画面を読み込み直す。間違いは、Vite の赤い画面に出す。
 * okeru に同じ仕組みが入ったら、消してそちらを使う。
 */
import { join, resolve, sep } from 'node:path';

import type { Plugin } from 'vite';

const target = 'wasm32-unknown-unknown';

/** `folder` は、Cargo.toml のあるフォルダー。できた物は、その中の `pkg` に入る */
export function rust(folder: string): Plugin {
  const own = resolve(import.meta.dirname, folder);
  let isDev = false;
  /** 直っていない間違い。開き直した画面にも出す */
  let trouble = '';

  const run = async (command: string[]): Promise<void> => {
    const env = { ...process.env, CARGO_TERM_COLOR: 'never' };
    const child = Bun.spawn(command, { cwd: own, env, stdout: 'ignore', stderr: 'pipe' });
    const [said, code] = await Promise.all([new Response(child.stderr).text(), child.exited]);
    if (code !== 0) throw new Error(said.replaceAll(/^ +(?:Compiling|Checking) .*\n/gmu, ''));
  };

  /** Cargo.lock の wasm-bindgen と同じ版の道具。違う版では動かないので、このフォルダーに入れる */
  const tool = async (): Promise<string> => {
    const lock = await Bun.file(join(own, 'Cargo.lock')).text();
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
    if (!(await Bun.file(made).exists())) {
      console.warn(`rust: wasm-bindgen ${version} を入れています（初めの 1 回だけ）`);
      await run([
        'cargo',
        'install',
        'wasm-bindgen-cli',
        '--version',
        version,
        '--locked',
        '--root',
        root,
      ]);
    }
    return made;
  };

  const make = async (): Promise<void> => {
    const from = performance.now();
    await run(['cargo', 'build', '--locked', '--target', target, ...(isDev ? [] : ['--release'])]);
    const about = await Bun.file(join(own, 'Cargo.toml')).text();
    const name = /^name = "(?<name>[^"]+)"/mu.exec(about)?.groups?.['name'] ?? '';
    const built = join(own, 'target', target, isDev ? 'debug' : 'release', `${name}.wasm`);
    await run([
      await tool(),
      built,
      '--target',
      'web',
      '--no-typescript',
      '--out-dir',
      join(own, 'pkg'),
    ]);
    console.warn(`rust: ${((performance.now() - from) / 1000).toFixed(1)} 秒でビルドしました`);
  };

  return {
    name: 'rust',
    configResolved({ command }) {
      isDev = command === 'serve';
    },
    config: () => ({ server: { watch: { ignored: [`${own}/target/**`, `${own}/pkg/**`] } } }),
    async buildStart() {
      try {
        await run(['rustup', 'target', 'add', target]);
        await make();
      } catch (error) {
        if (!isDev || !(error instanceof Error)) throw error;
        trouble = error.message;
        console.error(trouble);
      }
    },
    configureServer(server) {
      const show = (): void => {
        const err = { message: trouble, stack: '', plugin: 'rust' };
        if (trouble !== '') server.ws.send({ type: 'error', err });
      };
      server.ws.on('connection', show);
      let running: Promise<void> | undefined;
      let isLate = false;
      const again = async (): Promise<void> => {
        isLate = false;
        try {
          await make();
          trouble = '';
          server.moduleGraph.invalidateAll();
          server.ws.send({ type: 'full-reload' });
        } catch (error) {
          trouble = error instanceof Error ? error.message : String(error);
          console.error(trouble);
          show();
        }
        // ビルドの間にまた保存されていたら、もう一度
        if (isLate) await again();
      };
      server.watcher.on('all', (_, path) => {
        if (!path.startsWith(own + sep) || !/\.(?:rs|toml|lock)$/u.test(path)) return;
        isLate = true;
        running ??= again().finally(() => {
          running = undefined;
        });
      });
    },
  };
}
