/** The key of an app and what is signed with it. That an app becomes the newer version is tried in update.ts. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createPublicKey, verify } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { aboutOf } from '../src/model/about';
import { configOf } from '../src/model/options';
import { orderedOf } from '../src/model/update';
import { keyFor, prepareKey } from '../src/update/key';
import { writeUpdate } from '../src/update/sign';

const { env } = process;
const before = { HOME: env['HOME'], USERPROFILE: env['USERPROFILE'] };
let folder = '';
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'okeru-signed-'));
});
afterAll(async () => {
  delete env['OKERU_UPDATE_KEY'];
  delete env['OKERU_UPDATE_KEY_PASSWORD'];
  Object.assign(env, before);
  await rm(folder, { recursive: true, force: true });
});
const aboutWith = (publicKey: string, version = '1.2.3-beta.1'): ReturnType<typeof aboutOf> =>
  aboutOf({
    id: 'io.example.memo',
    name: 'メモ',
    program: 'メモ',
    version,
    kinds: [],
    allow: [],
    update: { from: 'https://example.com/app/', publicKey, file: 'update-linux-x64.json' },
  });
const publicIn = (said: string): string => /publicKey: '([\da-f]{64})'/u.exec(said)?.[1] ?? '';

test('a key is made once, and only its public half is shown', async () => {
  const { id } = aboutWith('0'.repeat(64));
  const script = join(folder, 'home.ts');
  // os.homedir() reads the environment that the program began with
  await Bun.write(
    script,
    `import { prepareKey } from ${JSON.stringify(join(import.meta.dir, '../src/update/key.ts'))};
    console.log(await prepareKey(${JSON.stringify(id)} as never));`,
  );
  const home = join(folder, 'home');
  const run = (more = {}): Promise<string> =>
    Bun.$`${process.execPath} ${script}`
      .env({ ...env, HOME: home, USERPROFILE: home, ...more })
      .text();
  const password = { OKERU_UPDATE_KEY_PASSWORD: 'secret words' };
  const first = await run(password);
  const file = Bun.file(join(home, '.okeru', `${id}.pem`));
  const pem = await file.text();
  expect(pem).toContain('ENCRYPTED PRIVATE KEY');
  if (process.platform !== 'win32') {
    const { mode } = await file.stat();
    expect(mode % 0o1000).toBe(0o600);
  }
  expect(first).not.toContain(pem.split('\n')[1] ?? '');
  expect(publicIn(first)).toHaveLength(64);
  expect(publicIn(await run(password))).toBe(publicIn(first));
  expect(await file.text()).toBe(pem);

  Object.assign(env, password, { OKERU_UPDATE_KEY: pem });
  expect(publicIn(await prepareKey(id))).toBe(publicIn(first));
  await expect(keyFor(id, aboutWith('0'.repeat(64)).update?.publicKey as never)).rejects.toThrow(
    'does not belong to',
  );
  env['OKERU_UPDATE_KEY_PASSWORD'] = 'other words';
  await expect(prepareKey(id)).rejects.toThrow('cannot be read');
  Object.assign(env, password);

  // A server would change the name of this file, and the version is only in what is signed
  const about = aboutWith(publicIn(first));
  const key = await keyFor(id, about.update?.publicKey as never);
  const outdir = join(folder, 'release');
  const installer = join(outdir, 'メモ_1.2.3~beta.1_amd64.deb');
  await Bun.write(installer, 'package');
  await writeUpdate(about, key, installer);
  const names = await readdir(outdir);
  expect(names).toContain('io.example.memo-1.2.3-beta.1.deb');
  const told = (await Bun.file(join(outdir, 'update-linux-x64.json')).json()) as {
    signed: string;
    signature: string;
  };
  const isBy = (text: string, signature: string): boolean =>
    verify(null, Buffer.from(text), createPublicKey(key), Buffer.from(signature, 'hex'));
  expect(isBy(told.signed, told.signature)).toBe(true);
  const release = JSON.parse(told.signed) as { signature: string };
  expect(release).toMatchObject({
    id,
    for: 'update-linux-x64.json',
    version: '1.2.3-beta.1',
    file: 'io.example.memo-1.2.3-beta.1.deb',
    size: 7,
  });
  expect(isBy('package', release.signature)).toBe(true);
});

test('what is no address or no key is said', () => {
  const wrong = (from: string, publicKey = '0'.repeat(64)): unknown =>
    configOf({ update: { from, publicKey } });
  expect(wrong('https://example.com/app')).toHaveProperty('value');
  expect(wrong('http://example.com/app')).toMatchObject({
    wrong: expect.stringContaining('begins with https://') as string,
  });
  expect(wrong('https://example.com', '-----BEGIN PRIVATE KEY-----')).toMatchObject({
    wrong: expect.stringContaining('okeru-webview update-key') as string,
  });
  expect(aboutWith('0'.repeat(64)).update?.from as string).toBe('https://example.com/app');
});

test('a version that cannot be compared is refused', () => {
  ['1.2.3', '1.2.3-beta.10', '0.0.1+5'].forEach((version) => orderedOf(version));
  ['1.2', '01.2.3', '1.2.3.4', '1.2.3-01', '1.2.3~rc1'].forEach((version) => {
    expect(() => orderedOf(version)).toThrow('such as 1.2.3');
  });
});
