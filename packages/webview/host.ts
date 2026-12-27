/**
 * この OS の窓を Rust から組み立てて、bin/ に置く: `mise run build:window`。
 * npm に出すときは、GitHub の Actions（.github/workflows/window.yml）が 4 つの機械で動かして集める。
 */
import { chmod, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const OWN = import.meta.dir;
const MANIFEST = join(OWN, 'host/Cargo.toml');
const TARGET = process.env['CARGO_TARGET_DIR'] ?? join(OWN, 'host/target');

type Way = { name: string; targets: string[]; env?: Record<string, string> };
/** 1 つのファイルで Apple シリコンと Intel の両方。どちらの Mac でも組み立てられ、作ったアプリをどちらにも渡せる */
const mac: Way = {
  name: 'darwin',
  targets: ['aarch64-apple-darwin', 'x86_64-apple-darwin'],
  env: { MACOSX_DEPLOYMENT_TARGET: '11.0' },
};
const ways: Partial<Record<string, Way>> = {
  'darwin-arm64': mac,
  'darwin-x64': mac,
  // C の実行時の部品（VCRUNTIME140.dll）が入っていない Windows でも開くように、中に入れる
  'win32-x64': {
    name: 'win32-x64',
    targets: ['x86_64-pc-windows-msvc'],
    env: { RUSTFLAGS: '-C target-feature=+crt-static' },
  },
  'linux-x64': { name: 'linux-x64', targets: ['x86_64-unknown-linux-gnu'] },
  'linux-arm64': { name: 'linux-arm64', targets: ['aarch64-unknown-linux-gnu'] },
};
const here = `${process.platform}-${process.arch}`;
const way = ways[here];
if (way === undefined) throw new Error(`${here} では組み立てられない`);

const ending = process.platform === 'win32' ? '.exe' : '';
const env = { ...process.env, ...way.env };
await Bun.$`rustup target add ${way.targets}`.cwd(OWN);
await Bun.$`cargo build --release --locked --manifest-path ${MANIFEST} ${way.targets.flatMap((target) => ['--target', target])}`.env(
  env,
);
const built = way.targets.map((target) =>
  join(TARGET, target, 'release', `okeru-webview${ending}`),
);
const folder = join(OWN, 'bin', way.name);
const out = join(folder, `okeru-webview${ending}`);
await mkdir(folder, { recursive: true });
const [only = ''] = built;
await (built.length > 1
  ? Bun.$`lipo -create ${built} -output ${out}`
  : Bun.write(out, Bun.file(only)));
await chmod(out, 0o755);
console.warn(`${out}: ${String(Bun.file(out).size)} バイト`);
