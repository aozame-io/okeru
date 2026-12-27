import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { manifest, png } from '../e2e/site';
import { finish, type FinishOptions } from '../src/finish';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map((folder) => rm(folder, { recursive: true })));
});

const page = '<html><head></head><body></body></html>';
async function finished(
  options: FinishOptions,
  files: Record<string, string> = {},
): Promise<{ folder: string; warnings: string[]; id: string }> {
  const folder = await mkdtemp(join(tmpdir(), 'okeru-test-'));
  made.push(folder);
  const all = { 'icon-192.png': png(192), 'icon-512.png': png(512), ...files };
  await Promise.all(Object.entries(all).map(([name, body]) => writeFile(join(folder, name), body)));
  const { warnings, id } = await finish(folder, { manifest, ...options });
  return { folder, warnings, id };
}
const refused = (options: FinishOptions): Promise<unknown> =>
  expect(finished(options)).rejects.toThrow();

describe('keep と resend', () => {
  test('書き間違いは、ビルドのときに止める', async () => {
    await refused({ keep: { 'api/*': 'network-first' } });
    await refused({ keep: { '/api?x=*': 'network-first' } });
    await refused({ keep: { '/api/*': 'network' as 'network-first' } });
    await refused({ keep: { '/api/*': { how: 'cache-first', orElse: 'none.png' } } });
    await refused({ resend: ['api/messages'] });
  });

  test('決まりが変われば、ファイルが同じでも別の版になる', async () => {
    const plain = await finished({});
    const more = await finished({ resend: ['/api/*'] });
    expect(more.id).not.toBe(plain.id);
  });
});

describe('addToWorker', () => {
  test('import のあるコードや書き間違いは、ビルドのときに止める', async () => {
    const { folder } = await finished({});
    await writeFile(join(folder, 'bad.js'), "import { x } from './x.js';");
    await refused({ addToWorker: join(folder, 'bad.js') });
  });
});

describe('startPwa() の呼び忘れ', () => {
  test('どこからも呼ばれていなければ、サービスワーカーを始めるファイルを足す', async () => {
    const { folder } = await finished({ base: '/app/' }, { 'index.html': page });
    const index = await readFile(join(folder, 'index.html'), 'utf8');
    expect(index).toContain('<script src="/app/okeru-start.js" defer></script></head>');
    expect(await readFile(join(folder, 'okeru-start.js'), 'utf8')).toContain('"sw.js"');
    await finish(folder, { manifest, base: '/app/' });
    expect(await readFile(join(folder, 'index.html'), 'utf8')).toBe(index);
  });

  test('呼ばれていれば何も足さず、ページが無ければ教える', async () => {
    const { folder } = await finished({}, { 'index.html': page, 'app.js': 'x("okeru:build")' });
    expect(await readFile(join(folder, 'index.html'), 'utf8')).not.toContain('okeru-start');
    const { warnings } = await finished({});
    expect(warnings.join('')).toContain('startPwa()');
  });
});

describe('ほかのアプリからの共有', () => {
  const shared = (method: 'GET' | 'POST'): FinishOptions => ({
    manifest: {
      ...manifest,
      share_target: { action: '/share', method, params: { text: 'words' } },
    },
  });
  const worker = ({ folder }: { folder: string }): Promise<string> =>
    readFile(join(folder, 'sw.js'), 'utf8');

  test('onReceived() を呼ぶアプリでだけ、ワーカーが受け取る', async () => {
    const taken = await finished(shared('POST'), { 'app.js': 'x("okeru:received")' });
    expect(await worker(taken)).toContain(
      '"received":{"action":"/share","fields":{"text":"words"}}',
    );
    const left = await finished(shared('POST'));
    expect(await worker(left)).not.toContain('"received":{');
    expect(left.warnings.join('')).toContain('onReceived()');
  });

  test('GET では届かないことを教える。GET だけなら何も言わない', async () => {
    const taken = await finished(shared('GET'), { 'app.js': 'x("okeru:received")' });
    expect(taken.warnings.join('')).toContain("method 'POST'");
    const plain = await finished(shared('GET'));
    expect(plain.warnings.join('')).not.toContain('onReceived()');
  });
});
