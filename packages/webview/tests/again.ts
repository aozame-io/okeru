/** Only to find out why an app ends when one of its windows is closed. */
import { join } from 'node:path';

import type { open as Open } from '../src/test';
import { make } from './made';

const SAMPLE = join(import.meta.dir, 'sample');
const AT_ONCE = 4;
await using made = await make();
const { folder } = made;
const notes = join(folder, 'notes');
await Bun.build({ entrypoints: [join(SAMPLE, 'makers/index.html')], outdir: notes });
await Bun.write(
  join(notes, 'manifest.webmanifest'),
  JSON.stringify({ name: 'Notes', icons: [{ src: 'icon.png', sizes: '512x512' }] }),
);
await Bun.write(join(notes, 'icon.png'), Bun.file(join(SAMPLE, 'icon.png')));
const app = await made.cli('notes', '--id', 'io.example.notes', '--out', 'native-notes');
const { open } = (await import(join(folder, 'node_modules/@okeru/webview/dist/test.js'))) as {
  open: typeof Open;
};
const end = Date.now() + Number(process.env['TIME'] ?? 60_000);
const count = { closed: 0, crashed: 0, other: 0 };
async function round(): Promise<void> {
  if (Date.now() > end) return;
  await using opened = await open({ app });
  let code: number | null | undefined;
  const watch = async (): Promise<void> => {
    code = await opened.ended;
  };
  void watch();
  try {
    const page = await opened.window();
    const others = await Array.from({ length: AT_ONCE }).reduce<
      Promise<Awaited<ReturnType<typeof opened.window>>[]>
    >(async (before) => {
      const all = await before;
      await page.click('a');
      const one = await opened.window();
      return [...all, one];
    }, Promise.resolve([]));
    await Promise.all(others.map((other) => other.click('#nothing').catch(() => 'not there')));
    await others.reduceRight(async (before, other) => {
      await before;
      await other.click('#quit');
      await page.text('h1');
      count.closed += 1;
    }, Promise.resolve());
  } catch (error) {
    await Bun.sleep(500);
    count[code === null ? 'crashed' : 'other'] += 1;
    console.error(String(error), code);
  }
  await round();
}
await round();
console.error(`RESULT lingers ${String(process.env['LINGERS'])}: ${JSON.stringify(count)}`);
