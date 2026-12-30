/** タブを本当のマウスでつかんで、ウィンドウの外やほかのウィンドウへ運ぶ: `mise run test:editor:drag`。動いている間はマウスに触らない */
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { open } from '@okeru/webview/test';

const { platform } = process;
const folder = await mkdtemp(join(tmpdir(), 'editor-'));
await Promise.all(
  ['one.md', 'two.md', 'three.md'].map((name) => Bun.write(join(folder, name), `# ${name}\n`)),
);
const problems: string[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.warn(`${isRight ? '○' : '×'} ${what}`);
  if (!isRight) problems.push(`${what}: ${JSON.stringify(is)} ≠ ${JSON.stringify(wanted)}`);
};

/** Linux の outerHeight には、openbox の描くタイトルバーが入らない */
const TITLE = platform === 'linux' ? 20 : 0;
type Point = readonly [number, number];
const HANDS = join(import.meta.dir, '../../packages/webview/tests/drag');
async function drag([x, y]: Point, [toX, toY]: Point): Promise<void> {
  const numbers = [x, y, toX, toY].map((at) => Math.round(at));
  if (platform === 'darwin') await Bun.$`swift ${join(HANDS, 'page.swift')} ${numbers}`;
  else if (platform === 'win32') {
    const script = `Add-Type -Path '${join(HANDS, 'page.cs')}'; [Drag]::Run(${numbers.join(', ')}, $false)`;
    await Bun.$`powershell -NoProfile -Command ${script}`;
  } else {
    const parts = Array.from({ length: 14 }, (_, at) => (at + 1) / 14);
    // 着いてからも、人の手と同じく少し揺らす。WebKitGTK は、動いたときにしか dragover を出さない
    const way = [...parts, ...[2, 4, 2, 0].map((by) => 1 + by / Math.abs(toX - x || 1))].map(
      (part) => [Math.round(x + (toX - x) * part), Math.round(y + (toY - y) * part)].map(String),
    );
    const steps = way.flatMap((at) => ['mousemove', ...at, 'sleep', '0.1']);
    await Bun.$`xdotool mousemove ${numbers.slice(0, 2)} sleep 0.2 mousedown 1 sleep 0.2 ${steps} sleep 0.5 mouseup 1`;
  }
  await Bun.sleep(1500);
}

await using desktop =
  platform === 'linux' ? Bun.spawn(['openbox'], { stdio: ['ignore', 'ignore', 'ignore'] }) : null;
if (desktop !== null) await Bun.sleep(1000);
try {
  const native = join(import.meta.dir, 'native');
  const own = platform === 'win32' ? 'editor.exe' : 'editor';
  const app = join(native, (await readdir(native)).find((name) => name.endsWith('.app')) ?? own);
  await using opened = await open({ app, files: [folder] });
  const page = await opened.window();
  type Page = typeof page;
  const tabsOf = (at: Page): Promise<string[]> =>
    at.evaluate(() => [...document.querySelectorAll('[role=tab]')].map((one) => one.textContent));
  /** 画面の上での、その要素の真ん中 */
  const middle = async (at: Page, selector: string, index = 0): Promise<Point> => {
    const said = await at.evaluate(
      (what: string, which: number) => {
        const box = document.querySelectorAll(what)[which]!.getBoundingClientRect();
        const edge = (outerWidth - innerWidth) / 2;
        const top = screenY + outerHeight - edge - innerHeight;
        const place = [screenX + edge + box.x + box.width / 2, top + box.y + box.height / 2];
        return { place, all: [screenX, screenY, outerWidth, outerHeight, innerWidth, innerHeight] };
      },
      selector,
      index,
    );
    console.warn(selector, index, said);
    const [x = 0, y = 0] = said.place;
    return [x, y + TITLE];
  };
  const place = (at: Page, box: readonly number[]): Promise<void> =>
    at.evaluate(
      (x: number, y: number, width: number, height: number) => {
        moveTo(x, y);
        resizeTo(width, height);
      },
      ...(box as [number, number, number, number]),
    );

  await page.text('footer', '3 ファイル');
  await place(page, [10, 40, 560, 360]);
  const pick = async (name: string): Promise<void> => {
    await page.evaluate((title: string) => {
      const rows = [...document.querySelectorAll<HTMLElement>('[role=treeitem]')];
      rows.find((row) => row.textContent.startsWith(title))?.click();
    }, name);
    await page.text('.cm-content', `# ${name}`);
  };
  await pick('one.md');
  await pick('two.md');
  await pick('three.md');
  await Bun.sleep(1000);

  const first = await middle(page, '[role=tab]', 0);
  const [thirdX, thirdY] = await middle(page, '[role=tab]', 2);
  await drag(first, [thirdX + 20, thirdY]);
  same('マウスで並べ替える', await tabsOf(page), ['two.md', 'three.md', 'one.md']);

  await page.evaluate(() => document.execCommand('insertText', false, '書きかけ\n'));
  await page.text('[role=tab][aria-selected=true]', '未保存');
  const taken = await page.evaluate(() =>
    [...document.querySelectorAll('[role=tab]')].findIndex(
      (one) => one.getAttribute('aria-selected') === 'true',
    ),
  );
  const name = (await tabsOf(page))[taken]!.replace(' 未保存', '');
  await drag(await middle(page, '[role=tab]', taken), [620, 440]);
  const part = await opened.window();
  await part.text('.cm-content', '書きかけ');
  same('外で放すと、新しいウィンドウになる', await tabsOf(part), [`${name} 未保存`]);
  same('元のウィンドウからは消える', (await tabsOf(page)).length, 2);
  const at = await part.evaluate(() => [screenX, screenY]);
  console.warn('新しいウィンドウの位置', at);
  await place(part, [600, 40, 400, 360]);
  await Bun.sleep(1000);

  await drag(await middle(page, '[role=tab]', 0), await middle(part, '[role=tab]', 0));
  await part.text('[role=tablist]', 'two.md');
  same(
    'ほかのウィンドウのタブの列へ移る',
    [(await tabsOf(page)).length, (await tabsOf(part)).length],
    [1, 2],
  );

  await drag(await middle(part, '[role=tab]', 0), await middle(page, '[role=tab]', 0));
  await drag(await middle(part, '[role=tab]', 0), await middle(page, '[role=tab]', 0));
  same(
    '書きかけごと戻る',
    (await tabsOf(page)).toSorted(),
    ['three.md', 'two.md', `${name} 未保存`].toSorted(),
  );
  await Bun.sleep(1000);
  const isOpen = await Promise.race([
    part.evaluate(() => true).catch(() => false),
    Bun.sleep(3000).then(() => false),
  ]);
  same('空になったウィンドウは閉じる', isOpen, false);
} finally {
  await rm(folder, { recursive: true, force: true });
}
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
}
