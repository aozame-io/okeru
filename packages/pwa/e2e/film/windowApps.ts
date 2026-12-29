/**
 * @okeru/webview の動画に出すアプリを作る。examples/memo に、メニューとショートカットキーを足したもの。
 * 足すコード（MENU・SAVE・KEYS）は、動画にもそのまま出す。
 */
import { cp, mkdir, mkdtemp, readdir, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { change, ENGLISH, EXAMPLES, type Locale } from './apps';

const WEBVIEW = join(import.meta.dir, '../../../webview');
const ID = 'io.example.memo';

const WORDS = {
  ja: { name: 'メモ', file: 'ファイル', save: '保存…', other: '議事録' },
  en: { name: 'Notes', file: 'File', save: 'Save…', other: 'Minutes' },
} as const;

const OTHER = {
  ja: '<h2>12 月の定例会</h2><p>参加者：3 人</p><ul><li>次の公開日を決める<li>写真を選ぶ<li>次回は 1 月 12 日</ul>',
  en: '<h2>December meeting</h2><p>Three people</p><ul><li>Choose the next release day<li>Pick the photos<li>Meet again on January 12</ul>',
} as const;

const codeFor = (locale: Locale) => ({
  menu: `await setMenu([
  {
    label: '${WORDS[locale].file}',
    items: [
      {
        label: '${WORDS[locale].save}',
        onClick: save,
      },
    ],
  },
]);`,
  save: `const file = await showSaveFilePicker({
  suggestedName: '${WORDS[locale].name}.txt',
});
const out = await file.createWritable();
await out.write(notes);
await out.close();`,
  keys: `await setShortcuts({
  'CmdOrCtrl+Shift+Space': showWindow,
});`,
});

export type WindowApps = {
  /** 作ったアプリの元があるフォルダ。`dist`・`native`・`release` がある */
  folder: string;
  /** ビルドした Web アプリ */
  page: string;
  program: string;
  /** メモの前に開いておく、ほかのアプリ */
  other: string;
  names: { app: string; other: string; saved: string };
  code: ReturnType<typeof codeFor>;
  /** 本物のコマンドが出した行 */
  said: { pack: string; installer: string };
  /** 窓のプログラムの大きさ（バイト） */
  size: number;
  remove: () => Promise<void>;
};

export async function buildWindowApps(locale: Locale): Promise<WindowApps> {
  // 依存へのリンクは、写すと元の場所を指すようになる
  const source = await mkdtemp(join(EXAMPLES, '.film-'));
  const work = await mkdtemp(join(tmpdir(), 'okeru-film-apps-'));
  const words = WORDS[locale];
  const code = codeFor(locale);
  const cli = async (...args: string[]): Promise<string> => {
    const said = await Bun.$`${process.execPath} ${join(WEBVIEW, 'dist/cli.js')} ${args}`
      .cwd(work)
      .text();
    return said.trim();
  };

  await cp(join(EXAMPLES, 'memo'), source, {
    recursive: true,
    filter: (path) => !path.endsWith('/dist'),
  });
  await symlink(WEBVIEW, join(source, 'node_modules/@okeru/webview'));
  if (locale === 'en') await change(source, ENGLISH);
  await change(source, {
    'public/manifest.webmanifest': [
      ['"name": "メモ"', `"name": "${words.name}"`],
      // メニューの地の色になる
      ['"background_color": "#8a5a00"', '"background_color": "#faf9f7"'],
    ],
    'src/main.ts': [["import './style.css';", "import './style.css';\nimport './window';"]],
  });
  await Bun.write(
    join(source, 'src/window.ts'),
    `import { setMenu, setShortcuts, showWindow } from '@okeru/webview/page';
import { load } from './notes';
const save = async () => {
const notes = load().map(({ text }) => text).join('\\n');
${code.save}
};
${code.menu}
${code.keys}
`,
  );
  await Bun.$`bunx --bun vite build --outDir ${join(work, 'dist')}`.cwd(source).quiet();
  await rm(source, { recursive: true });

  await mkdir(join(work, 'other'));
  await Bun.write(
    join(work, 'other/index.html'),
    `<!doctype html><meta charset="utf-8"><title>${words.other}</title><body style="padding:4px 28px;font:16px/1.9 sans-serif">${OTHER[locale]}`,
  );
  await Bun.write(
    join(work, 'other/manifest.webmanifest'),
    JSON.stringify({ name: words.other, background_color: '#ffffff' }),
  );
  await cli('other', '--id', 'io.example.other', '--out', 'other-native');
  const pack = await cli('dist', '--id', ID, '--allow', 'shortcuts', '--app-version', '1.0.0');
  await cli('installer', 'native');
  const [installer = ''] = await readdir(join(work, 'release'));
  const program = join(work, 'native', words.name.toLowerCase());
  return {
    folder: work,
    page: join(work, 'dist'),
    program,
    other: join(work, 'other-native', words.other.toLowerCase()),
    names: { app: words.name, other: words.other, saved: `${words.name}.txt` },
    code,
    said: { pack, installer: `release/${installer} is ready to hand out` },
    size: Bun.file(program).size,
    remove: () => rm(work, { recursive: true, force: true }),
  };
}
