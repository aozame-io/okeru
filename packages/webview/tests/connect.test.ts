import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { mayConnect, notConnected } from '../src/connect';

test('a rule lets in what the window lets in', () => {
  const fits = (rule: string, ...addresses: string[]): boolean[] =>
    addresses.map((address) => mayConnect([rule], address));
  expect(
    fits('https://a.example', 'https://a.example/b', 'http://a.example', 'https://b.a.example'),
  ).toEqual([true, false, false]);
  expect(fits('https://a.example:*', 'https://a.example:8443', 'https://a.example')).toEqual([
    true,
    true,
  ]);
  expect(fits('https://a.example:443', 'https://a.example/')).toEqual([true]);
  expect(
    fits(
      'https://*.a.example',
      'https://b.a.example',
      'https://a.example',
      'https://b.a.example:8443',
    ),
  ).toEqual([true, false, false]);
  expect(
    fits('https://*', 'https://a.example', 'http://a.example', 'https://a.example:8443'),
  ).toEqual([true, false, false]);
  expect(fits('https://*:8443', 'https://a.example:8443', 'https://a.example')).toEqual([
    true,
    false,
  ]);
  expect(fits('local', 'http://localhost:3000', 'http://nas.local', 'https://a.example')).toEqual([
    true,
    true,
    false,
  ]);
  expect(fits('all', 'http://a.example:1')).toEqual([true]);
});

test('whoever makes the app hears what would not come', async () => {
  const page = await mkdtemp(join(tmpdir(), 'okeru-connect-'));
  try {
    await Bun.write(
      join(page, 'index.html'),
      `<!doctype html><link rel="canonical" href="https://site.example/">
      <link rel="stylesheet" href="https://fonts.example/a.css"><script src='https://cdn.example/a.js'></script>
      <!-- <script src="https://old.example/a.js"></script> --><a href="https://other.example/">other</a>
      <iframe allow="camera" src="https://video.example/1"></iframe><script src="/own.js"></script>`,
    );
    await Bun.write(
      join(page, 'in/a.css'),
      '@import "https://fonts.example/b.css"; a { background: url(https://img.example/a.png) }',
    );
    const said = await notConnected(page, ['https://cdn.example']);
    expect(said).toContain("connect: ['https://");
    const named = [...(said ?? '').matchAll(/'https:\/\/(\w+)\.example'/gu)];
    expect(new Set(named.map(([, name]) => name))).toEqual(new Set(['fonts', 'img', 'video']));
    expect(await notConnected(page, ['all'])).toBeUndefined();
  } finally {
    await rm(page, { recursive: true });
  }
});
