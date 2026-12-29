/** 調べ用。wry に、頼みごとが来てから答えるまでのログを足す */
import { homedir } from 'node:os';
import { join } from 'node:path';

import { Glob } from 'bun';

const manifest = join(import.meta.dir, '../host/Cargo.toml');
await Bun.$`cargo fetch --manifest-path ${manifest}`;
const cargo = process.env['CARGO_HOME'] ?? join(homedir(), '.cargo');
const [file] = await Array.fromAsync(
  new Glob('registry/src/*/wry-0.58.2/src/webview2/mod.rs').scan({
    cwd: cargo,
    absolute: true,
    dot: true,
  }),
);
if (file === undefined) throw new Error('no wry');
const before = await Bun.file(file).text();
const put = (text: string, [from, to]: readonly [string, string]): string => {
  if (text.split(from).length !== 2) throw new Error(`not once: ${from}`);
  return text.replace(from, () => to);
};
const after = [
  [
    `        span.record("uri", &uri);\n`,
    `        span.record("uri", &uri);\n        static COUNT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);\n        let number = COUNT.fetch_add(1, std::sync::atomic::Ordering::SeqCst);\n        eprintln!("REQ {number} got {webview_id} {uri}");\n`,
  ],
  [
    `          let async_responder = Box::new(move |sent_response| {\n            let handler = move || {\n              match Self::prepare`,
    `          eprintln!("REQ {number} deferral {:?}", deferral.as_ref().err());\n          let async_responder = Box::new(move |sent_response| {\n            eprintln!("REQ {number} answered");\n            let handler = move || {\n              eprintln!("REQ {number} runs");\n              match Self::prepare`,
  ],
  [
    `                  let _ = args.SetResponse(&response);\n                }\n                Err(e) => {\n                  if`,
    `                  let done = args.SetResponse(&response);\n                  eprintln!("REQ {number} set {done:?}");\n                }\n                Err(e) => {\n                  eprintln!("REQ {number} error {e:?}");\n                  if`,
  ],
  [
    `              if let Ok(deferral) = &deferral {\n                let _ = deferral.Complete();`,
    `              if let Ok(deferral) = &deferral {\n                let done = deferral.Complete();\n                eprintln!("REQ {number} complete {done:?}");`,
  ],
  [
    `      let _res = PostMessageW(Some(hwnd), *EXEC_MSG_ID, WPARAM(raw as _), LPARAM(0));\n`,
    `      let _res = PostMessageW(Some(hwnd), *EXEC_MSG_ID, WPARAM(raw as _), LPARAM(0));\n      if _res.is_err() { eprintln!("REQ post {_res:?}"); }\n`,
  ],
] as const;
await Bun.write(file, after.reduce(put, before.replaceAll('\r\n', '\n')));
console.warn(file);
