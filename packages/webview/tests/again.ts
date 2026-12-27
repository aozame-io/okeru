/** Only to find out why an app ends when one of its windows is closed. */
import { join } from 'node:path';

import type { open as Open } from '../src/test';
import { make } from './made';
await using made = await make();
const { folder } = made;
const notes = join(folder, 'notes');
await Bun.build({
  entrypoints: [join(import.meta.dir, 'sample/makers/index.html')],
  outdir: notes,
});
await Bun.write(
  join(notes, 'manifest.webmanifest'),
  JSON.stringify({ name: 'Notes', icons: [{ src: 'icon.png', sizes: '512x512' }] }),
);
await Bun.write(join(notes, 'icon.png'), Bun.file(join(import.meta.dir, 'sample/icon.png')));
const app = await made.cli('notes', '--id', 'io.example.notes', '--out', 'native-notes');
const { open } = (await import(join(folder, 'node_modules/@okeru/webview/dist/test.js'))) as {
  open: typeof Open;
};
const isSlow = process.env['WAIT'] !== undefined;
const times = Number(process.env['TIMES'] ?? 40);
async function once(at: number): Promise<number> {
  const steps: string[] = [];
  try {
    await using opened = await open({ app });
    const page = await opened.window();
    await page.click('a');
    const other = await opened.window();
    await other.text('h1');
    if (isSlow) await other.click('#nothing').catch(() => 'it is not there');
    await other.click('#quit');
    steps.push('other closed');
    await page.click('#quit');
    steps.push('page closed');
    const code = await opened.ended;
    if (code !== 0) throw new Error(`it ended with ${String(code)}`);
    return 0;
  } catch (error) {
    console.error(at, String(error), steps);
    return 1;
  }
}
const bad = await Array.from({ length: times }).reduce<Promise<number>>(
  async (before, _, at) => (await before) + (await once(at)),
  Promise.resolve(0),
);
console.error(`bad: ${String(bad)} of ${String(times)}`);
