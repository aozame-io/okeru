/** What is removed before an app is made anew. A mistake here takes away the files of a person. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { isIn } from '../../pwa/src/isIn';
import { MARK } from '../src/about';
import { clear } from '../src/folder';

let root = '';
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'okeru folder '));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

test('a folder of somebody else stays as it is', async () => {
  const folder = join(root, 'other');
  await Bun.write(join(folder, 'letter.txt'), 'mine');
  // The mark counts only where okeru puts it
  await Bun.write(join(folder, 'deep', MARK), '{}');
  await expect(clear(folder, folder)).rejects.toThrow('has other things in it');
  expect(await Bun.file(join(folder, 'letter.txt')).text()).toBe('mine');
});

test('what okeru made is removed, and nothing beside it', async () => {
  const [made, beside] = [join(root, 'made'), join(root, 'made-too')];
  await Promise.all([
    Bun.write(join(made, 'Contents', MARK), '{}'),
    Bun.write(join(made, 'old.txt'), 'old'),
    Bun.write(join(beside, 'letter.txt'), 'mine'),
  ]);
  await clear(made, join(made, 'Contents'));
  expect(await readdir(root)).not.toContain('made');
  expect(await readdir(beside)).toEqual(['letter.txt']);
});

test('an empty folder, and one that is not there, are fine', async () => {
  const empty = join(root, 'empty');
  await mkdir(empty);
  await clear(empty, empty);
  await clear(empty, empty);
  expect(await readdir(root)).not.toContain('empty');
});

test('a folder is known to lie in another by its way, and not by its letters', () => {
  const within = ['dist', 'dist/', 'dist/a/b', './dist/..a', 'other/../dist/a'];
  expect(within.filter((path) => !isIn(path, 'dist'))).toEqual([]);
  const outside = ['.', '..', 'dist-new', 'dist/../a', '/dist', '../dist'];
  expect(outside.filter((path) => isIn(path, 'dist'))).toEqual([]);
});
