/** The body of a form, read again as a server does. */
import { expect, test } from 'bun:test';

import { blobOf } from '../src/page/form';

const again = (form: FormData): Promise<FormData> => new Response(blobOf(form)).formData();

test('texts and files arrive as they were', async () => {
  const bytes = Uint8Array.from({ length: 256 }, (_, at) => at);
  const form = new FormData();
  form.append('名前', 'あおき 🐟');
  form.append('same', 'one');
  form.append('same', '');
  form.append('file', new File([bytes], '写真 1.png', { type: 'image/png' }));
  // It looks like the end of a part, and is none
  form.append('text', '\r\n------okeru--\r\n');
  const got = await again(form);
  expect([...got.keys()]).toEqual([...form.keys()]);
  expect(got.get('名前')).toBe('あおき 🐟');
  expect(got.getAll('same')).toEqual(['one', '']);
  expect(got.get('text')).toBe('\r\n------okeru--\r\n');
  const file = got.get('file');
  if (!(file instanceof File)) throw new Error('the file is none');
  expect([file.name, file.type]).toEqual(['写真 1.png', 'image/png']);
  expect(await file.bytes()).toEqual(bytes);
});

test('a name cannot bring a header or a part of its own', async () => {
  const form = new FormData();
  form.append('a"\r\nX-Other: 1\r\n\r\nb', 'text');
  form.append('file', new File(['x'], 'a"; name="b\r\n.txt'));
  const text = await blobOf(form).text();
  expect(text).toContain('name="a%22%0D%0AX-Other: 1%0D%0A%0D%0Ab"\r\n\r\ntext\r\n');
  expect(text).toContain('filename="a%22; name=%22b%0D%0A.txt"\r\n');
  expect(text).toContain('Content-Type: application/octet-stream\r\n');
});

test('every line ends as a server wants it, but not in a file', async () => {
  const form = new FormData();
  form.append('text', 'a\nb\rc\r\nd');
  form.append('file', new File(['a\nb'], 'a.txt'));
  const got = await again(form);
  expect(got.get('text')).toBe('a\r\nb\r\nc\r\nd');
  const file = got.get('file');
  expect(file instanceof File && (await file.text())).toBe('a\nb');
});

test('two forms have no border in common', () => {
  const [one, other] = [blobOf(new FormData()), blobOf(new FormData())];
  expect(one.type).toStartWith('multipart/form-data; boundary=----okeru');
  expect(one.type).not.toBe(other.type);
});
