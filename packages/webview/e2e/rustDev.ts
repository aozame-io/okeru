/** What is written in Rust is built with the app, and again while the app is being made, in a real window: `mise run test:window -- rust rustPage rustDev`. */
import { join } from 'node:path';

import { picture } from './with/hands';
import { make } from './with/made';

const SAMPLE = join(import.meta.dir, 'sample');
/** The first time, all that the helper needs is built, too. */
const LONGEST = 300_000;
// The tool that is built for the page is only tried here, so it need not be fast
process.env['CARGO_PROFILE_RELEASE_OPT_LEVEL'] = '0';
await using made = await make();
const { folder } = made;
const app = join(folder, 'dev-app');
const rust = join(app, 'helper/src/main.rs');
const inRust = (...functions: string[]): string =>
  [...functions.map((one) => `#[okeru::function]\n${one}`), 'fn main() { okeru::run() }'].join(
    '\n',
  );
const forPage = join(app, 'count/src/lib.rs');
const inPage = (number: number): string =>
  `use wasm_bindgen::prelude::*;\n#[wasm_bindgen]\npub fn count() -> u32 { ${String(number)} }\n#[wasm_bindgen]\npub fn same(number: u32) -> u32 { number }`;
const crate = await Bun.file(join(SAMPLE, 'rust/Cargo.toml')).text();
await Bun.write(
  join(app, 'helper/Cargo.toml'),
  crate.replace('../../../rust', '../../node_modules/@okeru/webview/rust'),
);
await Promise.all([
  Bun.write(rust, inRust('fn say() -> String { "first".into() }')),
  Bun.write(join(app, 'okeru.config.ts'), "export default { wasm: ['count'] };"),
  Bun.write(
    join(app, 'count/Cargo.toml'),
    '[package]\nname = "count"\nedition = "2024"\n[lib]\ncrate-type = ["cdylib"]\n[dependencies]\nwasm-bindgen = "=0.2.131"\n[workspace]',
  ),
  Bun.write(forPage, inPage(1)),
  Bun.write(join(app, 'public/manifest.webmanifest'), '{ "name": "Notes" }'),
  Bun.write(
    join(app, 'index.html'),
    '<h1>Notes</h1><script type="module" src="/main.ts"></script>',
  ),
  Bun.write(
    join(app, 'main.ts'),
    `import * as helper from '@okeru/helper';
    import { count, same } from '@okeru/wasm/count';
    const from: { outside: any } = { outside: 'three' };
    const load = crypto.randomUUID();
    const tell = async (): Promise<void> => {
      const said = await helper.say().catch(String);
      const wrong = await Promise.try(() => same(from.outside)).catch(String);
      const shown = document.querySelector('vite-error-overlay');
      const isWrong = shown !== null;
      const why = shown?.shadowRoot?.querySelector('.message')?.textContent;
      const body = JSON.stringify({ load, said, isWrong, why, wrong, count: count(), names: Object.keys(helper) });
      const answer = await fetch('/~said', { method: 'POST', body });
      if ((await answer.text()) === 'close') window.close();
      setTimeout(() => void tell(), 100);
    };
    void tell();`,
  ),
  // Not for the helper to tell
  Bun.write(join(app, 'other.ts'), 'export const text: string = 3;'),
  Bun.write(
    join(app, 'tsconfig.json'),
    '{ "compilerOptions": { "strict": true, "module": "esnext", "moduleResolution": "bundler", "target": "esnext", "lib": ["esnext", "dom"], "noEmit": true, "types": [] }, "files": ["main.ts", "other.ts"] }',
  ),
  Bun.write(
    join(app, 'vite.config.ts'),
    `import { existsSync, writeFileSync } from 'node:fs';
    import { text } from 'node:stream/consumers';
    import { webview } from '@okeru/webview/vite';
    const told = {
      name: 'told',
      configureServer({ middlewares }) {
        middlewares.use('/~said', async (request, response) => {
          writeFileSync(${JSON.stringify(join(folder, 'told.txt'))}, await text(request));
          response.end(existsSync(${JSON.stringify(join(folder, 'close'))}) ? 'close' : 'go on');
        });
      },
    };
    export default { build: { target: 'esnext' }, plugins: [webview({ id: 'io.example.dev', helper: 'helper' }), told] };`,
  ),
  Bun.write(join(folder, 'told.txt'), ''),
]);
await Bun.$`${process.execPath} add vite@8.4.4`.cwd(folder).quiet();

const problems: unknown[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.error(`okeru-webview: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push({ what, is, wanted });
};
const cli = join(folder, 'node_modules/@okeru/webview/dist/cli.js');
const log = join(folder, 'log.txt');
const child = made.openLogged(log, process.execPath, cli, 'dev', app);
type Told = {
  load: string;
  wrong: string | number;
  count: number;
  said: string;
  isWrong: boolean;
  names: string[];
};
async function heard(isIt: (one: Told) => boolean, end = Date.now() + LONGEST): Promise<Told> {
  const text = await Bun.file(join(folder, 'told.txt')).text();
  // It may be half written
  const one = await Promise.try(() => JSON.parse(text) as Told).catch(() => undefined);
  if (one !== undefined && isIt(one)) return one;
  if (Date.now() > end || child.exitCode !== null) {
    await picture('rust-dev');
    throw new Error(`the page did not say it, but: ${text}`);
  }
  await Bun.sleep(50);
  return heard(isIt, end);
}

const first = await heard(() => true);
same('the page calls the helper, which was built with it', first.said, 'first');
same(
  'WebAssembly takes no text for a number',
  first.wrong,
  'Error: `number` does not fit: invalid type: string "three", expected u32',
);
await Bun.write(rust, inRust('fn say() -> String { "second".into() }'));
const second = await heard(({ said }) => said === 'second');
same('the new one takes its place, and the page stays as it is', second.load, first.load);
await Bun.write(rust, inRust('fn say() -> String { 3 }'));
const wrong = await heard(({ isWrong }) => isWrong);
same('what is wrong is shown, and the one before stays', wrong.said, 'second');
await Bun.write(
  rust,
  inRust('fn say() -> String { "third".into() }', 'fn more_of_it(count: u32) -> u32 { count }'),
);
const third = await heard(({ said, isWrong }) => said === 'third' && !isWrong);
same('with other functions, the page is loaded again', third.load === second.load, false);
same('and has them', third.names.toSorted(), ['moreOfIt', 'say']);
same('what is written in Rust for the page is there, too', third.count, 1);
await Bun.write(forPage, inPage(2));
const fourth = await heard(({ count }) => count === 2);
same('and is loaded again when it is new', fourth.load === third.load, false);
// Nobody may have the file open where it is called
const logged = async (text: string, end = Date.now() + LONGEST): Promise<boolean> => {
  const all = await Bun.file(log).text();
  if (all.includes(text)) return true;
  if (Date.now() > end) return false;
  await Bun.sleep(100);
  return logged(text, end);
};
await Bun.write(rust, inRust('fn say(name: String) -> String { name }'));
same('what does not fit any more is told at once', await logged('error TS2554'), true);
await Bun.write(rust, inRust('fn say() -> String { "fourth".into() }'));
await heard(({ said }) => said === 'fourth');
await Bun.write(join(folder, 'close'), '');
const timer = setTimeout(() => child.kill(), LONGEST);
same('all ends with the window', await child.exited, 0);
clearTimeout(timer);

const build = async (): Promise<{ exitCode: number; text: string }> => {
  const done = await Bun.$`${process.execPath} --bun x --no-install vite build`
    .cwd(app)
    .quiet()
    .nothrow();
  return { exitCode: done.exitCode, text: `${done.stdout.toString()}${done.stderr.toString()}` };
};
const built = await build();
same('one command makes all of it', built.exitCode, 0);
const all = await Array.fromAsync(new Bun.Glob('**/okeru.json').scan(join(app, 'native')));
const texts = await Promise.all(all.map((name) => Bun.file(join(app, 'native', name)).text()));
same(
  'the app has its helper',
  texts.map((text) => /"helper":\s*"frames"/u.test(text)),
  [true],
);
await Bun.write(rust, inRust('fn say(name: String) -> String { name }'));
const refused = await build();
same('it is not built when the page does not fit any more', refused.exitCode === 0, false);
same('and says where', /main\.ts\(\d+,\d+\): error TS2554/u.test(refused.text), true);
same('and nothing of others', refused.text.includes('other.ts'), false);

if (problems.length > 0) {
  console.error(await Bun.file(log).text());
  console.error(Bun.inspect({ problems, built, refused }, { depth: 9 }));
  process.exitCode = 1;
}
