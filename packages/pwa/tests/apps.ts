/** doctor の試験で調べるアプリ */
import { expect } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { manifest, png } from '../e2e/site';
import { diagnose } from '../src/doctor/doctor';
import { finish, type FinishOptions } from '../src/finish';

const made: string[] = [];
/** 試験ごとに呼び、作ったものを消す */
export async function clear(): Promise<void> {
  await Promise.all(made.splice(0).map((folder) => rm(folder, { recursive: true })));
}

export type Files = Record<string, string | Uint8Array>;
export const write = async (folder: string, files: Files): Promise<void> => {
  await Promise.all(
    Object.entries(files).map(async ([name, body]) => {
      await mkdir(join(folder, name, '..'), { recursive: true });
      await writeFile(join(folder, name), body);
    }),
  );
};
export async function projectOf(files: Files): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'okeru-doctor-'));
  made.push(root);
  await write(root, files);
  return root;
}
export const page = '<html><head></head><body></body></html>';
export const built: Files = {
  'dist/index.html': page,
  'dist/about/index.html': page,
  'dist/a b/logo@2x.png': png(8),
  'dist/app.js': 'okeru:build',
  'dist/icon-192.png': png(192),
  'dist/icon-512.png': png(512),
};
export const vite: Files = {
  'package.json': JSON.stringify({
    scripts: { dev: 'vite', build: 'vite build' },
    devDependencies: { vite: '8.4.4', '@okeru/pwa': '0.1.0' },
  }),
  'vite.config.ts': "import { okeru } from '@okeru/pwa/vite';",
};
/** 仕上げたアプリ */
export async function finished(options: FinishOptions = {}, files: Files = {}): Promise<string> {
  const root = await projectOf({ ...vite, ...built, ...files });
  await finish(join(root, 'dist'), { manifest, ...options });
  return root;
}
/** 見つけたものを 1 行ずつ。印と、何がまちがいか */
export async function found(
  target: string | undefined,
  options: Parameters<typeof diagnose>[1] = {},
): Promise<string[]> {
  const { findings } = await diagnose(target, options);
  return findings.map(({ kind, what }) => `${kind}: ${what}`);
}

/** 見つけたものの数と、それぞれに入っているはずの言葉 */
export function says(lines: readonly string[], parts: readonly string[]): void {
  expect(lines).toHaveLength(parts.length);
  parts.forEach((part, at) => {
    expect(lines[at]).toContain(part);
  });
}
