/** @okeru/webview の窓の絵（docs/images/window.png）を、本物のウィンドウで開いた家計簿から撮る: `mise run site:picture:window` */
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDesk } from './film/desk';

const ROOT = join(import.meta.dir, '../../..');
const SIZE = { width: 1280, height: 824 };
/** 窓の枠の、線と題の高さ */
const FRAME = { line: 1, title: 37 };

const now = new Date();
const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
  .map((part) => String(part).padStart(2, '0'))
  .join('-');
const entries = [
  { id: '1', day, kind: '食べもの', yen: 2480 },
  { id: '2', day, kind: '日用品', yen: 1320 },
  { id: '3', day, kind: '交通', yen: 960 },
];

const work = await mkdtemp(join(tmpdir(), 'okeru-window-'));
const page = join(work, 'page');
await cp(join(ROOT, 'examples/.site/budget'), page, { recursive: true });
const index = Bun.file(join(page, 'index.html'));
const html = await index.text();
const stored = JSON.stringify(JSON.stringify({ budget: 50_000, entries }));
await index.write(
  html.replace('<head>', `<head><script>localStorage['okeru-budget:data']=${stored}</script>`),
);
const cli = join(ROOT, 'packages/webview/dist/cli.js');
await Bun.$`${process.execPath} ${cli} ${page} --id io.example.budget --out ${join(work, 'native')}`.quiet();

const desk = await openDesk('ja', SIZE, 1);
desk.start(join(work, 'native/家計簿'));
const shown = await desk.waitForWindow('家計簿');
await desk.place(
  shown,
  { x: 0, y: 0 },
  { width: SIZE.width - FRAME.line * 2, height: SIZE.height - FRAME.title - FRAME.line },
);
// 書体と、出てくるときの動きが落ち着くまで
await Bun.sleep(3000);
await desk.screenshot(join(ROOT, 'docs/images/window.png'));
await desk.close();
await rm(work, { recursive: true });
