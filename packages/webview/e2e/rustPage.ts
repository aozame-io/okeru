/** The Rust of the page and that of the helper call each other, in a real window: `mise run test:window -- rust rustPage rustDev`. Needs `cargo`. */
import { cp } from 'node:fs/promises';
import { join } from 'node:path';

import type { open as Open } from '../src/test';
import { readLaunched, tried } from './sample/rust/page';
import { make } from './with/made';

// The tool that is built for the page is only tried here, so it need not be fast
process.env['CARGO_PROFILE_RELEASE_OPT_LEVEL'] ??= '0';
await using made = await make();
const { folder } = made;
const problems: unknown[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.error(`okeru-webview: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push({ what, is, wanted });
};
const app = join(folder, 'both');
const crate = async (sample: string, name: string): Promise<void> => {
  await cp(join(import.meta.dir, 'sample', sample), join(app, name), {
    recursive: true,
    filter: (path) => !/[/\\](?:target|page\.ts)$/u.test(path),
  });
  const manifest = Bun.file(join(app, name, 'Cargo.toml'));
  const text = await manifest.text();
  await manifest.write(
    `${text.replace('../../../rust', '../../node_modules/@okeru/webview/rust')}\n[workspace]\n`,
  );
};
await Promise.all([
  crate('rust', 'helper'),
  crate('rustPage', 'inside'),
  Bun.write(
    join(app, 'okeru.config.ts'),
    "export default { wasm: ['inside'], webview: { id: 'io.example.both', helper: 'helper' } };",
  ),
  Bun.write(join(app, 'public/manifest.webmanifest'), '{ "name": "Both" }'),
  Bun.write(join(app, 'index.html'), '<h1>Both</h1><script type="module" src="/main.ts"></script>'),
  Bun.write(
    join(app, 'main.ts'),
    `import * as helper from '@okeru/helper';
    import { try_it } from '@okeru/wasm/inside';
    Object.assign(globalThis, { helper, tryIt: try_it });`,
  ),
  Bun.write(
    join(app, 'vite.config.ts'),
    `import { webview } from '@okeru/webview/vite';
    export default { build: { target: 'esnext' }, plugins: [webview()] };`,
  ),
]);
await Bun.$`${process.execPath} add vite@8.4.4`.cwd(folder).quiet();
const build = async (): Promise<{ exitCode: number; text: string }> => {
  const done = await Bun.$`${process.execPath} --bun x --no-install vite build`
    .cwd(app)
    .quiet()
    .nothrow();
  return { exitCode: done.exitCode, text: `${done.stdout.toString()}${done.stderr.toString()}` };
};
const built = await build();
if (built.exitCode !== 0) throw new Error(built.text);

const file = join(folder, 'メモ.txt');
await Bun.write(file, 'from the disk');
const { open } = (await import(join(folder, 'node_modules/@okeru/webview/dist/test.js'))) as {
  open: typeof Open;
};
{
  await using opened = await open({ app: join(app, 'native'), files: [file] });
  const page = await opened.window();
  // The WebAssembly begins first, and the page says what it has only then
  const isReady = async (left = 200): Promise<boolean> => {
    if (await page.evaluate(() => 'tryIt' in globalThis)) return true;
    if (left === 0) return false;
    await Bun.sleep(50);
    return isReady(left - 1);
  };
  same('the page has begun', await isReady(), true);
  await page.evaluate(readLaunched);
  const says = (what: string): Promise<unknown> => page.evaluate(tried, what);
  same('values, bytes and files go there and back', await says('values'), 'from the disk');
  same(
    'streams go both ways',
    await says('streams'),
    'Ok(Begun) Ok(Read { so_far: 1 }) Err("it went wrong")',
  );
  same('who does not wait any more stops the call', await says('stopped'), '1');
  same('the helper calls the page', await says('asked'), 'one,two');
  same(
    'it is told that the helper has ended',
    await says('ends'),
    'Error: the helper of the app has ended',
  );
  same(
    'and the helper is told that the page has panicked',
    await says('panics'),
    'Error: the page has panicked: on purpose',
  );
}

// ---- When one side is written anew, and the other is not

const inside = Bun.file(join(app, 'inside/src/lib.rs'));
const right = await inside.text();
const wrong = async (from: string, to: string): Promise<string> => {
  await inside.write(right.replace(from, to));
  const { exitCode, text } = await build();
  return exitCode === 0 ? 'it was built' : text;
};
const takes = await wrong('fn fail(why: String) -> u32;', 'fn fail(why: String) -> String;');
same(
  'a build stops where the two do not fit',
  takes.includes('inside calls fail(String) -> String, and the helper has fail(String) -> u32'),
  true,
);
const types = await wrong('so_far: u32', 'so_far: u64');
same(
  'also in the types',
  types.includes('Step is not the same type in inside and in the helper'),
  true,
);
if (problems.length > 0) {
  console.error(Bun.inspect(problems, { depth: 9 }), takes.slice(-2000), types.slice(-2000));
  process.exitCode = 1;
}
