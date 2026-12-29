/** 調べ用。wry が、待たせずに新しいウィンドウを断る形も選べるようにする */
import { homedir } from 'node:os';
import { join } from 'node:path';

import { Glob } from 'bun';

await Bun.$`cargo fetch --manifest-path ${join(import.meta.dir, '../host/Cargo.toml')}`;
const cargo = process.env['CARGO_HOME'] ?? join(homedir(), '.cargo');
const [file] = await Array.fromAsync(
  new Glob('registry/src/*/wry-0.58.2/src/webview2/mod.rs').scan({
    cwd: cargo,
    absolute: true,
    dot: true,
  }),
);
if (file === undefined) throw new Error('no wry');
const read = await Bun.file(file).text();
const before = read.replaceAll('\r\n', '\n');
const from = `            let deferral = args.GetDeferral()?;\n            // Use`;
if (before.split(from).length !== 2) throw new Error('not once');
const now = `            if std::env::var_os("OKERU_B").is_some() {\n              let _ = new_window_req_handler(uri, features);\n              args.SetHandled(true)?;\n              return Ok(());\n            }\n`;
await Bun.write(
  file,
  before.replace(from, () => now + from),
);
