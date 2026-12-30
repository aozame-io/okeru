/** 作ったアプリ（native）を本物の窓で開いて使う: `bun run app && bun run test`（画面の無い Linux では xvfb-run -a を付ける） */
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { open } from '@okeru/webview/test';

const problems: string[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.warn(`${isRight ? '○' : '×'} ${what}`);
  if (!isRight) problems.push(`${what}: ${JSON.stringify(is)} ≠ ${JSON.stringify(wanted)}`);
};

const folder = await mkdtemp(join(tmpdir(), 'photo-'));
try {
  const native = join(import.meta.dir, 'native');
  const own = process.platform === 'win32' ? 'photo.exe' : 'photo';
  const inside = await readdir(native);
  const app = join(native, inside.find((name) => name.endsWith('.app')) ?? own);
  await using opened = await open({ app });
  const page = await opened.window();
  /** 写真の左上の 1 点の色 */
  const dot = (): Promise<number[]> =>
    page.evaluate(() => {
      const brush = document.querySelector('canvas')?.getContext('2d');
      return [...(brush?.getImageData(0, 0, 1, 1).data ?? [])];
    });
  const size = (): Promise<string> => page.text('footer span');
  /** 決まった色の写真を、ファイルを選んだときと同じように渡す */
  const give = (name: string, kind: string): Promise<void> =>
    page.evaluate(
      async (called: string, type: string) => {
        const drawn = new OffscreenCanvas(40, 20);
        const brush = drawn.getContext('2d');
        if (brush !== null) brush.fillStyle = 'rgb(100 100 100)';
        brush?.fillRect(0, 0, 40, 20);
        const blob = type === '' ? new Blob(['写真ではない']) : await drawn.convertToBlob({ type });
        const input = document.querySelector<HTMLInputElement>('input[type=file]');
        const given = new DataTransfer();
        given.items.add(new File([blob], called));
        if (input !== null) input.files = given.files;
        input?.dispatchEvent(new Event('change'));
      },
      name,
      kind,
    );

  await page.text('#took', 'ミリ秒');
  same('初めに見本が出る', await size(), '1500 × 1000');
  await give('灰色.png', 'image/png');
  await page.text('.name', '灰色.png');
  same('写真を開く', [await size(), await dot()], ['40 × 20', [100, 100, 100, 255]]);

  await page.fill('label:nth-of-type(4) input', '50');
  await page.text('label:nth-of-type(4) output', '+50');
  same('スライダーを動かすと、写真が変わる', await dot(), [120, 100, 80, 255]);
  await page.click('header [aria-pressed]');
  same('元の写真と比べる', await dot(), [100, 100, 100, 255]);
  await page.click('header [aria-pressed]');

  const saved = join(folder, 'saved.png');
  opened.choose(saved);
  await page.click('.najimu-button-is-strong');
  await page.text('.najimu-button-is-strong:enabled');
  const until = Date.now() + 5000;
  // oxlint-disable-next-line no-restricted-syntax -- ファイルができるのを待つ
  while (!(await Bun.file(saved).exists()) && Date.now() < until) await Bun.sleep(50);
  const head = new Uint8Array(await Bun.file(saved).slice(0, 24).arrayBuffer());
  same('PNG で保存する', [head[1], head[2], head[3], head[19], head[23]], [80, 78, 71, 40, 20]);

  await page.click('header button:nth-of-type(3)');
  await page.text('footer span', '20 × 40');
  same('回す', await size(), '20 × 40');
  await give('だめ.png', '');
  const said = await page.text('[role=alert]', '開けません');
  same('写真でなければ、そう言う', said, 'だめ.png は、写真として開けませんでした');
  same('前の写真は残る', await size(), '20 × 40');
} finally {
  await rm(folder, { recursive: true, force: true });
}
if (problems.length > 0) throw new Error(problems.join('\n'));
