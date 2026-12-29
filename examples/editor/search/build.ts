/** 検索（Rust）を WASM にして、画面から読める場所に置く。Rust が要る */
import { join } from 'node:path';

const own = import.meta.dir;
const target = 'wasm32-unknown-unknown';
await Bun.$`rustup target add ${target}`.cwd(own).quiet();
await Bun.$`cargo build --release --locked --target ${target}`.cwd(own).quiet();
const built = Bun.file(join(own, 'target', target, 'release/search.wasm'));
await Bun.write(join(own, '../src/search/search.wasm'), built);
console.warn(`search.wasm: ${String(built.size)} バイト`);
