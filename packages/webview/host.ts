/**
 * この OS の窓を Rust から組み立てて、bin/ に置く: `mise run build:window`。
 * npm に出すときは、GitHub の Actions（.github/workflows/window.yml）が 4 つの機械で動かして集める。
 */
import { chmod, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const OWN = import.meta.dir;
const MANIFEST = join(OWN, 'host/Cargo.toml');
const TARGET = process.env['CARGO_TARGET_DIR'] ?? join(OWN, 'host/target');

type Way = { name: string; target: string; env?: Record<string, string> };
/** Apple シリコンの Mac の分だけ（あおきさんの決定、2026-12-30）。組み立てるのは Intel の Mac でもできる */
const mac: Way = {
  name: 'darwin',
  target: 'aarch64-apple-darwin',
  env: { MACOSX_DEPLOYMENT_TARGET: '11.0' },
};
const ways: Partial<Record<string, Way>> = {
  'darwin-arm64': mac,
  'darwin-x64': mac,
  // C の実行時の部品（VCRUNTIME140.dll）が入っていない Windows でも開くように、中に入れる
  'win32-x64': {
    name: 'win32-x64',
    target: 'x86_64-pc-windows-msvc',
    env: { RUSTFLAGS: '-C target-feature=+crt-static' },
  },
  'linux-x64': { name: 'linux-x64', target: 'x86_64-unknown-linux-gnu' },
  'linux-arm64': { name: 'linux-arm64', target: 'aarch64-unknown-linux-gnu' },
};
const here = `${process.platform}-${process.arch}`;
const way = ways[here];
if (way === undefined) throw new Error(`${here} では組み立てられない`);

const ending = process.platform === 'win32' ? '.exe' : '';
const env = { ...process.env, ...way.env };
await Bun.$`rustup target add ${way.target}`.cwd(OWN);
await Bun.$`cargo build --release --locked --manifest-path ${MANIFEST} --target ${way.target}`.env(
  env,
);
const built = join(TARGET, way.target, 'release', `okeru-webview${ending}`);
const folder = join(OWN, 'bin', way.name);
const out = join(folder, `okeru-webview${ending}`);
await mkdir(folder, { recursive: true });
await Bun.write(out, Bun.file(built));
await chmod(out, 0o755);
console.warn(`${out}: ${String(Bun.file(out).size)} バイト`);
