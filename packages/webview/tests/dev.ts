/** Makes a small app with Vite while it is shown in its real window, by `okeru-webview dev`: `mise run test:dev`. */
import { cp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { picture } from './hands';
import { make } from './made';

const SAMPLE = join(import.meta.dir, 'sample');
const LONGEST = 150_000;
await using made = await make();
const { folder } = made;
const app = join(folder, 'dev-app');
await cp(join(SAMPLE, 'dev'), app, { recursive: true });
await Promise.all([
  Bun.write(
    join(app, 'public/manifest.webmanifest'),
    JSON.stringify({ name: 'Notes', icons: [{ src: 'icon.png', sizes: '512x512' }] }),
  ),
  Bun.write(join(app, 'public/icon.png'), Bun.file(join(SAMPLE, 'icon.png'))),
  Bun.write(
    join(app, 'vite.config.ts'),
    `import { appendFile } from 'node:fs/promises';
    import { text } from 'node:stream/consumers';
    import { appendFileSync, existsSync, writeFileSync } from 'node:fs';
    import { webview } from '@okeru/webview/vite';
    const told = {
      name: 'told',
      configureServer({ middlewares, ws }) {
        let asked = 0;
        ws.on('connection', () => {
          console.error('okeru-webview: the page listens', Date.now() - asked, 'ms after it asked for what changes');
          writeFileSync(${JSON.stringify(join(folder, 'listens.txt'))}, '');
        });
        middlewares.use((request, response, next) => {
          if (request.url === '/text.ts') asked = Date.now();
          response.once('finish', () => {
            appendFileSync(${JSON.stringify(join(folder, 'asked.txt'))}, \`\${response.statusCode} \${request.method} \${request.url}\\n\`);
          });
          next();
        });
        middlewares.use('/~said', async (request, response) => {
          await appendFile(${JSON.stringify(join(folder, 'told.txt'))}, await text(request) + '\\n');
          response.end(existsSync(${JSON.stringify(join(folder, 'close'))}) ? 'close' : 'go on');
        });
      },
    };
    export default { build: { target: 'esnext' }, plugins: [webview({ id: 'io.example.dev' }), told] };`,
  ),
  Bun.write(join(folder, 'told.txt'), ''),
]);
await Bun.$`${process.execPath} add vite@8.4.4`.cwd(folder).quiet();

const problems: unknown[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.error(`okeru-webview: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push({ what, is, wanted });
};
type Told = { load: string; text: string; page: string };
const told = Bun.file(join(folder, 'told.txt'));
/** The first that is so. */
async function heard(isIt: (one: Told) => boolean, end = Date.now() + LONGEST): Promise<Told> {
  const text = await told.text();
  const lines = text.split('\n').filter((line) => line !== '');
  const one = lines.map((line) => JSON.parse(line) as Told).find((line) => isIt(line));
  if (one !== undefined) return one;
  if (Date.now() > end) {
    await picture('dev');
    const asked = await Bun.file(join(folder, 'asked.txt'))
      .text()
      .catch(() => 'nothing');
    throw new Error(`the page did not say it, but: ${lines.join('\n')}\nIt asked for: ${asked}`);
  }
  await Bun.sleep(100);
  return heard(isIt, end);
}
/** Vite tells a change only to the pages that listen by then, and a page can speak before it does. */
async function listens(end = Date.now() + LONGEST): Promise<void> {
  if (await Bun.file(join(folder, 'listens.txt')).exists()) return;
  if (Date.now() > end) throw new Error('the page never listened for changes');
  await Bun.sleep(100);
  await listens(end);
}
const change = async (name: string, from: string, to: string): Promise<void> => {
  const path = join(app, name);
  const text = await Bun.file(path).text();
  await Bun.write(path, text.replace(from, to));
};
const temporary = async (): Promise<string[]> => {
  const inside = await readdir(tmpdir());
  return inside.filter((name) => name.startsWith('okeru-dev-'));
};

const before = await temporary();
const cli = join(folder, 'node_modules/@okeru/webview/dist/cli.js');
const child = made.openAt(process.execPath, cli, 'dev', app);
const first = await heard(() => true);
same('the page is in the window, at its own address, with its styles', first, {
  load: first.load,
  text: 'first text',
  page: 'first page',
  origin: process.platform === 'win32' ? 'http://app.localhost' : 'app://localhost',
  isInWindow: true,
  colours: ['rgb(1, 2, 3)', 'rgb(4, 5, 6)'],
});
await listens();
await change('text.ts', 'first', 'second');
const second = await heard(({ text }) => text === 'second text');
same('a change is there at once, and the page stays as it is', second.load, first.load);
await Bun.write(join(folder, 'close'), '');
await change('index.html', 'first page', 'second page');
const third = await heard(({ page }) => page === 'second page');
same('a change of the page loads it again', third.load === first.load, false);
const timer = setTimeout(() => child.kill(), LONGEST);
same('all ends with the window', await child.exited, 0);
clearTimeout(timer);
same('nothing is left of it', await temporary(), before);

// What is handed out is made of the same settings, and knows nothing of all this
await Bun.$`${process.execPath} --bun x --no-install vite build`.cwd(app);
const native = join(app, 'native');
const all = await Array.fromAsync(new Bun.Glob('**/*').scan(native));
const names = all.filter((name) => /okeru\.json$|Info\.plist$|\bpage[/\\]/u.test(name));
const texts = await Promise.all(names.map((name) => Bun.file(join(native, name)).text()));
same(
  'the app that is handed out has its page in it',
  names.some((name) => /page.index\.html$/u.test(name)),
  true,
);
same(
  'the app that is handed out knows of no server',
  names.filter((_, at) => /"dev"|localhost|Transport|@vite/u.test(texts[at] ?? '')),
  [],
);

if (problems.length > 0) {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
