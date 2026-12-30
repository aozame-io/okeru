/** MSW のワーカーとまとめるのは、画面に MSW が入ったビルドだけ。みんなに配るワーカー（sw.js）は変わらない */
import { afterEach, expect, spyOn, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { manifest, png } from '../e2e/site';
import { diagnose } from '../src/doctor/doctor';
import { finish } from '../src/finish';

const MOCKS = 'mockServiceWorker.js';
/** `msw init` が書くファイルの代わり */
const WORKER = "/** Mock Service Worker. */\nconst IT = '$& $1';\n";
/** 画面の側の MSW の印 */
const CLIENT = "okeru:build;post('INTEGRITY_CHECK_REQUEST');post('MOCK_ACTIVATE')";

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map((folder) => rm(folder, { recursive: true })));
});
async function appOf(files: Record<string, string>): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'okeru-mocks-'));
  made.push(folder);
  const all = {
    'icon-192.png': png(192),
    'icon-512.png': png(512),
    'index.html': '<html><head></head><body></body></html>',
    'app.js': 'okeru:build',
    ...files,
  };
  await Promise.all(Object.entries(all).map(([name, body]) => Bun.write(join(folder, name), body)));
  return folder;
}
const textOf = (folder: string, name: string): Promise<string> =>
  Bun.file(join(folder, name)).text();

test('画面に MSW が無いビルドは、置いてあるファイルに触らず、sw.js も同じ', async () => {
  const [without, beside] = await Promise.all([appOf({}), appOf({ [MOCKS]: WORKER })]);
  await finish(without, { manifest });
  const { warnings } = await finish(beside, { manifest });
  expect(await textOf(beside, MOCKS)).toBe(WORKER);
  expect(await textOf(beside, 'sw.js')).toBe(await textOf(without, 'sw.js'));
  expect(warnings.filter((line) => line.includes('MSW'))).toEqual([]);
  const { findings } = await diagnose(beside);
  expect(findings.filter(({ what }) => what.includes('MSW'))).toEqual([]);
});

test('画面に MSW があるビルドは、MSW のファイルだけに okeru を足し、公開しないように言う', async () => {
  const [without, folder] = await Promise.all([
    appOf({ 'app.js': CLIENT }),
    appOf({ 'app.js': CLIENT, [MOCKS]: WORKER }),
  ]);
  await finish(without, { manifest });
  const { warnings } = await finish(folder, { manifest });
  const worker = await textOf(folder, 'sw.js');
  expect(worker).toBe(await textOf(without, 'sw.js'));
  const joined = await textOf(folder, MOCKS);
  expect(joined).toContain(WORKER);
  expect(joined.endsWith(worker)).toBe(true);
  expect(warnings.join('\n')).toContain('MSW is in this build, in app.js');
  const { findings } = await diagnose(folder);
  expect(findings.map(({ kind, what }) => [kind, what])).toContainEqual([
    'warning',
    'MSW is in this build, so it can answer in place of your server',
  ]);

  // 同じフォルダーをもう 1 度仕上げても、二重にならない
  await finish(folder, { manifest });
  expect(await textOf(folder, MOCKS)).toBe(joined);
  // 画面から MSW が無くなれば、元に戻る
  await Bun.write(join(folder, 'app.js'), 'okeru:build');
  await finish(folder, { manifest });
  expect(await textOf(folder, MOCKS)).toBe(WORKER);
});

test('公開したアプリに MSW が入っていれば、まちがいとして言う', async () => {
  const folder = await appOf({ 'app.js': CLIENT, [MOCKS]: WORKER });
  await finish(folder, { manifest });
  // 公開した場所の代わりに、このフォルダーが答える
  const answers = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      (input: string | URL | Request) => {
        const { href, pathname } = new URL(input instanceof Request ? input.url : input);
        const name = pathname === '/' ? 'index.html' : pathname.slice(1);
        const answer = new Response(Bun.file(join(folder, name)));
        return Promise.resolve(Object.defineProperty(answer, 'url', { value: href }));
      },
      { preconnect: fetch.preconnect },
    ),
  );
  try {
    const { findings } = await diagnose('https://app.example/');
    expect(findings.filter(({ kind }) => kind === 'mistake').map(({ what }) => what)).toEqual([
      'MSW was published with the app, so it can answer people in place of your server',
    ]);
  } finally {
    answers.mockRestore();
  }
});
