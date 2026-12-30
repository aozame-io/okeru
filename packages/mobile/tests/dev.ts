/**
 * 固めた @okeru/mobile の `dev` で、Vite の画面を本物のアプリに出し、保存した物がすぐ映るのを見る。
 *
 *   bun packages/mobile/tests/dev.ts <iphone|ipad|android>
 */
import { expect } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/* oxlint-disable no-console -- 端末の試験の経過を、記録に残す */
const [device = ''] = process.argv.slice(2);
const isAndroid = device === 'android';
const PACKAGE = join(import.meta.dir, '..');
const folder = await mkdtemp(join(tmpdir(), 'okeru-mobile-try-'));
const told = join(folder, 'told.txt');

const FILES = {
  'package.json': '{ "private": true, "type": "module", "version": "1.2.3" }',
  'okeru.config.ts': `import { defineConfig } from '@okeru/mobile/config';
export default defineConfig({ mobile: { id: 'io.example.trying' } });
`,
  'public/manifest.webmanifest': JSON.stringify({
    name: 'Notes',
    icons: [{ src: 'icon.png', sizes: '512x512' }],
  }),
  'vite.config.ts': `import { appendFile } from 'node:fs/promises';
import { text } from 'node:stream/consumers';
export default { plugins: [{ name: 'told', configureServer({ middlewares, ws }) {
  ws.on('connection', () => void appendFile(${JSON.stringify(told)}, '{"listens":true}\\n'));
  middlewares.use('/~said', async (request, response) => {
    const data = new URL(request.url, 'http://a').searchParams.get('data');
    if (data !== null) await appendFile(${JSON.stringify(told)}, data + '\\n');
    response.end(await text(request));
  });
} }] };
`,
  // できるだけ厳しい決まりを書いたページにも、Vite が入れる
  'index.html': `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'" />
    <link rel="stylesheet" href="/main.css" />
  </head>
  <body><h1>first page</h1><script type="module" src="/main.ts"></script></body>
</html>
`,
  'main.css': 'h1 { color: rgb(1, 2, 3); }',
  'text.ts': "export const text = 'first text';",
  'main.ts': `import { text } from './text';
const load = crypto.randomUUID();
const at = document.querySelector('h1');
async function tell(now) {
  const sent = await fetch('/~said', { method: 'POST', body: 'sent' });
  const data = JSON.stringify({
    load, text: now, page: at.textContent, origin: location.origin, app: globalThis.okeruApp,
    colour: getComputedStyle(at).color, language: document.documentElement.lang, sent: [sent.status, await sent.text()],
  });
  await fetch('/~said?data=' + encodeURIComponent(data));
}
import.meta.hot?.accept('./text', (now) => void tell(now.text));
if (document.readyState === 'complete') void tell(text);
else addEventListener('load', () => void tell(text), { once: true });
`,
};

type Told = { load: string; text: string; page: string; sent: unknown; listens?: true };
async function heard(isIt: (one: Told) => boolean, seconds = 180): Promise<Told> {
  const end = Date.now() + seconds * 1000;
  // oxlint-disable-next-line no-restricted-syntax -- 間を空けて見に行き、見えたところで止める
  while (Date.now() < end) {
    // oxlint-disable-next-line no-await-in-loop -- 同上
    const text = await Bun.file(told).text();
    const lines = text.split('\n').filter((line) => line !== '');
    const one = lines.map((line) => JSON.parse(line) as Told).find(isIt);
    if (one !== undefined) return one;
    if (child.exitCode !== null) throw new Error('dev が先に終わった');
    // oxlint-disable-next-line no-await-in-loop -- 同上
    await Bun.sleep(200);
  }
  throw new Error(`画面から届かない: ${await Bun.file(told).text()}`);
}
async function change(name: string, from: string, to: string): Promise<void> {
  const text = await Bun.file(join(folder, name)).text();
  await Bun.write(join(folder, name), text.replace(from, to));
}
const temporary = async (): Promise<string[]> => {
  const inside = await readdir(tmpdir());
  return inside.filter((name) => name.startsWith('okeru-mobile-dev-'));
};

await Promise.all(Object.entries(FILES).map(([name, text]) => Bun.write(join(folder, name), text)));
await Bun.write(told, '');
await Bun.write(
  join(folder, 'public/icon.png'),
  Bun.file(join(import.meta.dir, 'sample/icon.png')),
);
const file = join(folder, 'package.tgz');
await Bun.$`${process.execPath} pm pack --cwd ${PACKAGE} --filename ${file} --quiet`.quiet();
await Bun.$`${process.execPath} add ${file} vite@8.4.4`.cwd(folder).quiet();

const cli = join(folder, 'node_modules/@okeru/mobile/dist/cli.js');
const started = Date.now();
const child = Bun.spawn([process.execPath, cli, 'dev', device], {
  cwd: folder,
  stdio: ['ignore', 'inherit', 'inherit'],
});
try {
  // 組み立てるのに、遅い機械では何分もかかる
  const first = await heard(({ text }) => text === 'first text', 900);
  console.log(`画面が出るまで: ${String(Math.round((Date.now() - started) / 1000))} 秒`);
  expect(first).toEqual({
    ...first,
    page: 'first page',
    origin: isAndroid ? 'https://app.localhost' : 'app://localhost',
    app: isAndroid ? 'android' : 'ios',
    colour: 'rgb(1, 2, 3)',
    language: 'en',
  } as Told);
  // Android は、アプリの自分のアドレスへ送った中身を渡してくれない
  const [status, answer] = isAndroid ? [501, 'full address'] : [200, 'sent'];
  expect(first.sent).toEqual([status, expect.stringContaining(answer)]);

  await heard(({ listens }) => listens === true);
  const saved = Date.now();
  await change('text.ts', 'first', 'second');
  const second = await heard(({ text }) => text === 'second text');
  console.log(`保存してから映るまで: ${String(Date.now() - saved)} ms`);
  expect(second.load).toBe(first.load); // 開き直さずに、そこだけ変わる
  await change('index.html', 'first page', 'second page');
  const third = await heard(({ page }) => page === 'second page');
  expect(third.load).not.toBe(first.load);

  child.kill('SIGINT');
  expect(await child.exited).toBe(0);
  expect(await temporary()).toEqual([]);
  console.log(`${device} で、作りながら見られた`);
} finally {
  child.kill();
  await rm(folder, { recursive: true, force: true });
}
