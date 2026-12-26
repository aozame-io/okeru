/** What a page writes into a file, against what the web says of it, without a window. */
import { beforeAll, expect, test } from 'bun:test';

import type { GivenFile } from '../src/page/files';

let Given: typeof GivenFile;
let stored = 'before';

beforeAll(async () => {
  Object.assign(globalThis, { PASS: 'word', SYSTEM: 'linux', ALLOWED: [] });
  globalThis.fetch = Object.assign(
    async (path: string, { body }: { body: BodyInit }) => {
      if (path.includes('/write/')) stored = await new Response(body).text();
      return new Response(stored, { headers: { 'x-written': '5' } });
    },
    { preconnect: () => undefined },
  ) as typeof fetch;
  ({ GivenFile: Given } = await import('../src/page/files'));
});
const file = (): GivenFile => new Given({ number: 1, name: 'a.txt' });

test('it is written only once it is closed', async () => {
  stored = 'before';
  const into = await file().createWritable();
  await into.write('new');
  expect(stored).toBe('before');
  await into.close();
  expect(stored).toBe('new');
});

test('what is there can be kept, and written into at a place', async () => {
  stored = 'abcdef';
  const into = await file().createWritable({ keepExistingData: true });
  await into.write({ type: 'write', position: 2, data: 'XY' });
  await into.write('Z');
  await into.seek(0);
  await into.write(new Uint8Array([49]));
  await into.close();
  expect(stored).toBe('1bXYZf');
});

test('a file is made shorter and longer', async () => {
  stored = 'abcdef';
  const into = await file().createWritable({ keepExistingData: true });
  await into.seek(6);
  await into.truncate(3);
  await into.write('!');
  await into.write({ type: 'write', position: 6, data: new Blob(['end']) });
  await into.close();
  expect(stored).toBe('abc!\0\0end');
});

test('a stream can be piped into it', async () => {
  const into = await file().createWritable();
  await new Blob(['pi', 'ped']).stream().pipeTo(into);
  expect(stored).toBe('piped');
});

test('what is given up leaves the file as it was', async () => {
  stored = 'before';
  const into = await file().createWritable();
  await into.write('half');
  await into.abort();
  expect(stored).toBe('before');
});

test('an order that lacks something is an error', async () => {
  const into = await file().createWritable();
  await expect(into.write({ type: 'write' })).rejects.toThrow('no data');
});
