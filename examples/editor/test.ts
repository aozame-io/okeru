/** 作ったアプリ（native）を本物の窓で開いて使う: `bun run app && bun run test`（画面の無い Linux では xvfb-run -a を付ける） */
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { open } from '@okeru/webview/test';

const folder = await mkdtemp(join(tmpdir(), 'editor-'));
const write = (path: string, text: string): Promise<number> => Bun.write(join(folder, path), text);
const read = (path: string): Promise<string> => Bun.file(join(folder, path)).text();
await Promise.all([
  write('README.md', '# はじめに\n'),
  write('src/main.ts', "import { milk } from './milk';\r\nconsole.log(milk);\r\n"),
  write('src/milk.ts', 'export const milk = "🐄 Milk";\n'),
  write('node_modules/other/index.js', 'milk'),
  write('cow.bin', 'milk\0\0'),
]);

const problems: string[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.warn(`${isRight ? '○' : '×'} ${what}`);
  if (!isRight) problems.push(`${what}: ${JSON.stringify(is)} ≠ ${JSON.stringify(wanted)}`);
};

try {
  const native = join(import.meta.dir, 'native');
  const own = process.platform === 'win32' ? 'editor.exe' : 'editor';
  const inside = await readdir(native);
  const app = join(native, inside.find((name) => name.endsWith('.app')) ?? own);
  await using opened = await open({ app, files: [folder] });
  const page = await opened.window();
  const pick = (name: string): Promise<void> =>
    page.evaluate((title: string) => {
      const rows = [...document.querySelectorAll<HTMLElement>('[role=treeitem]')];
      rows.find((row) => row.textContent.startsWith(title))?.click();
    }, name);
  const type = (text: string): Promise<boolean> =>
    page.evaluate((words: string) => document.execCommand('insertText', false, words), text);
  const tabs = (): Promise<string[]> =>
    page.evaluate(() => [...document.querySelectorAll('[role=tab]')].map((one) => one.textContent));

  await page.text('footer', '4 ファイル');
  same('渡したフォルダーを開く', await page.text('.name'), folder.split(/[\\/]/u).pop());
  await pick('src');
  await page.text('[role=tree]', 'main.ts');
  await pick('main.ts');
  await page.text('.cm-content', 'console.log');
  same('ファイルを開く', await tabs(), ['main.ts']);

  await type('// 🥛\n');
  await page.text('[role=tab]', '未保存');
  same('書くと、未保存の印が付く', await page.evaluate(() => document.title.startsWith('●')), true);
  await page.click('[aria-label="隣にも開く"]');
  await type('// 隣\n');
  const both = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.cm-content')].map((one) => one.innerText),
  );
  same('2 つに分けても、中身は同じ', [both.length, both[0] === both[1]], [2, true]);

  await page.click('[aria-label="フォルダーを検索"]');
  await page.fill('#words', 'milk');
  same(
    'WASM で、フォルダー全体から探す',
    (await page.text('#count', '5 か所')).slice(0, 4),
    '5 か所',
  );
  await page.fill('#words', '隣');
  same('書きかけの中身も探す', (await page.text('#count', '1 か所')).slice(0, 4), '1 か所');

  await page.click('[aria-label="保存"]');
  await page.evaluate(async () => {
    const until = Date.now() + 5000;
    const wait = async (): Promise<void> => {
      if (!document.title.startsWith('●') || Date.now() > until) return;
      await new Promise((done) => setTimeout(done, 50));
      return wait();
    };
    return wait();
  });
  const saved = await read('src/main.ts');
  same('保存すると、改行はあったとおり', saved.replaceAll('\r\n', '').includes('\n'), false);
  same(
    '書いた分がファイルに入る',
    saved.includes('// 🥛\r\n') && saved.includes('// 隣\r\n'),
    true,
  );

  await page.click('.cm-content');
  await type('x');
  await write('src/main.ts', 'ほかのアプリ');
  await page.answer(false);
  await page.click('[aria-label="保存"]');
  await Bun.sleep(300);
  same('ほかのアプリの変更を、黙って消さない', await read('src/main.ts'), 'ほかのアプリ');
  same('そのことを聞く', (await page.said()).length, 1);

  await page.click('[aria-label="ファイル"]');
  await pick('cow.bin');
  await page.text('[role=alert], [class*=notice]', 'cow.bin');
  same('文字でないファイルは開かない', (await tabs()).includes('cow.bin'), false);

  // 開いているファイルを、ほかのアプリが書き換えたとき
  await pick('milk.ts');
  await page.text('.cm-content', 'Milk');
  await write('src/milk.ts', 'export const milk = "Oat";\n');
  await page.text('.cm-content', 'Oat');
  same(
    'ほかのアプリの変更が、開いているタブに出る',
    await page.evaluate(() => document.title.startsWith('●')),
    true,
  );
  await write('src/new/tea.ts', 'export const tea = "matcha";\n');
  await page.text('footer', '5 ファイル');
  await page.text('[role=tree]', 'new');
  await page.click('[aria-label="フォルダーを検索"]');
  await page.fill('#words', 'matcha');
  same(
    '増えたファイルが、一覧と検索に出る',
    (await page.text('#count', '1 か所')).slice(0, 4),
    '1 か所',
  );
  await rm(join(folder, 'src/new'), { recursive: true });
  await page.text('footer', '4 ファイル');
  await page.click('[aria-label="ファイル"]');
  same(
    '消えたファイルは、一覧からも消える',
    (await page.text('[role=tree]')).includes('new'),
    false,
  );

  // ターミナル。開いたフォルダーで動き、作ったファイルが一覧に出る
  const press = (key: string, code: number): Promise<void> =>
    page.evaluate(
      (name: string, number: number) => {
        const at = document.querySelector('.xterm-helper-textarea');
        at?.dispatchEvent(new KeyboardEvent('keydown', { key: name, keyCode: number }));
        at?.dispatchEvent(new KeyboardEvent('keyup', { key: name, keyCode: number }));
      },
      key,
      code,
    );
  await page.click('footer button');
  await page.click('.xterm-screen');
  await Bun.sleep(1500);
  await page.evaluate(() => document.querySelector<HTMLElement>('.xterm-helper-textarea')?.focus());
  await type('echo made > here.txt && echo 6 x 7 is $((6*7))');
  await press('Enter', 13);
  const isWindows = process.platform === 'win32';
  await page.text('.xterm-rows', isWindows ? 'x 7 is' : 'x 7 is 42');
  await page.text('footer', '5 ファイル');
  same('ターミナルが、開いたフォルダーで動く', (await read('here.txt')).trim(), 'made');
  await page.click('[aria-label="ターミナルを隠す"]');
  await page.click('footer button');
  same('隠しても、中身は残る', (await page.text('.xterm-rows')).includes('7 is'), true);
  await page.evaluate(() => document.querySelector<HTMLElement>('.xterm-helper-textarea')?.focus());
  await type('exit');
  await press('Enter', 13);
  // 欄が消えると、下のボタンも押されていない形に戻る
  await page.text('footer button[aria-pressed=false]');
  const left = await page.evaluate(() => document.querySelectorAll('.xterm').length);
  same('シェルが終わると、欄も閉じる', left, 0);

  // タブを新しいウィンドウへ。書きかけも一緒に移る（マウスで移すのは drag.ts）
  await pick('README.md');
  await page.text('.cm-content', 'はじめに');
  await type('はなれ\n');
  await page.click('[aria-haspopup=menu]');
  await page.evaluate(() => {
    const items = [...document.querySelectorAll<HTMLElement>('[role=menuitem]')];
    items.find((one) => one.textContent.includes('新しいウィンドウ'))?.click();
  });
  const part = await opened.window();
  await part.text('.cm-content', 'はなれ');
  await part.text('[role=tab]', '未保存');
  const isThere = (await tabs()).some((one) => one.startsWith('README.md'));
  same('切り離したタブは、元のウィンドウから消える', isThere, false);
  const texts = await part.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.cm-content')].map((one) => one.innerText),
  );
  same('書きかけも移る', texts.length === 1 && texts[0]?.includes('はなれ\n'), true);
  // 未保存だと閉じる前に聞くので、画面が落ちたときと同じく、聞かずに読み直す
  await part.evaluate(() => {
    addEventListener('beforeunload', (event) => event.stopImmediatePropagation(), true);
    setTimeout(() => location.reload(), 50);
  });
  await Bun.sleep(1500);
  await part.text('.cm-content', 'はなれ');
  same(
    '切り離したウィンドウも、読み直すと戻る',
    (await part.text('[role=tab]')).trim(),
    'README.md 未保存',
  );
  await part.answer(true);
  await part.evaluate(() =>
    document.querySelector<HTMLElement>('[role=tab] ~ button[title$="を閉じる"]')?.click(),
  );
  await Bun.sleep(500);
  same('捨てた書きかけは、ファイルに入らない', await read('README.md'), '# はじめに\n');

  // 開き直す。画面が落ちて読み直したときも同じ
  await pick('README.md');
  await page.text('.cm-content', 'はじめに');
  await type('書きかけ\n');
  await Bun.sleep(600);
  const before = await tabs();
  await page.evaluate(() => void setTimeout(() => location.reload(), 50));
  await Bun.sleep(1500);
  await page.text('.cm-content', '書きかけ');
  same('開き直すと、タブと書きかけが戻る', await tabs(), before);
  same('ファイルは、保存するまでそのまま', await read('README.md'), '# はじめに\n');
} finally {
  await rm(folder, { recursive: true, force: true });
}
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
}
