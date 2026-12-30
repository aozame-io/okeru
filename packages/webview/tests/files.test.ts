/** What a page writes into a file, against what the web says of it, without a window. */
import { afterAll, beforeAll, expect, test } from 'bun:test';

import type { GivenFile } from '../src/page/files';
import type { FileNumber } from '../src/page/given';

let Given: typeof GivenFile;
let stored = 'before';
const realFetch = globalThis.fetch;

beforeAll(async () => {
  Object.assign(globalThis, {
    PASS: 'word',
    WINDOW: 'WindowId(1)',
    SYSTEM: 'linux',
    ALLOWED: [],
    OVERLAY: false,
    LINKED: true,
    ERRORS: false,
    location: { href: 'app://localhost/' },
  });
  globalThis.fetch = Object.assign(
    async (path: string, { body }: { body: BodyInit }) => {
      if (path.includes('/write/')) stored = await new Response(body).text();
      return new Response(stored, { headers: { 'x-written': '5' } });
    },
    { preconnect: () => undefined },
  ) as typeof fetch;
  ({ GivenFile: Given } = await import('../src/page/files'));
});
// The files of all tests run in one place, and others need the real one
afterAll(() => {
  globalThis.fetch = realFetch;
  Reflect.deleteProperty(globalThis, 'location');
});
const file = (): GivenFile => new Given({ number: 1 as FileNumber, name: 'a.txt' });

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

test('pieces of every kind are put together in their order', async () => {
  const into = await file().createWritable();
  const memory = new Uint8Array([97, 98, 99, 100]);
  await into.write(memory.subarray(1, 3));
  // What was written does not change with the memory that it came from
  memory.fill(0);
  await into.write('あ');
  await into.write(new Uint8Array([33]).buffer);
  await into.close();
  expect(stored).toBe('bcあ!');
  const more = await file().createWritable({ keepExistingData: true });
  await more.seek(5);
  await more.write(new Blob(['?']));
  await more.write('.');
  await more.close();
  expect(stored).toBe('bcあ?.');
});

test('a file can be read again and again, in every way', async () => {
  stored = '\uFEFFread';
  const read = await file().getFile();
  const bytes = await read.arrayBuffer();
  new Uint8Array(bytes).fill(0);
  expect(await read.text()).toBe('read');
  expect(await read.text()).toBe('read');
  expect(await new Response(read).text()).toBe('read');
  expect(read.size).toBe(7);
  expect(read.lastModified).toBe(5);
});
