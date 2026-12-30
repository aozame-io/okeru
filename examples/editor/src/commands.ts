/**
 * アプリができること。窓では OS のメニューになり、ブラウザではキーだけが効く。
 * 右の文字はメニューの書き方（`CmdOrCtrl+S`）で、`keyOf` がブラウザのキーと比べる。
 */
import type { Command } from '@najimu/ui/react';
import { isInWindow, setMenu } from '@okeru/webview/page';

const COMMANDS = {
  openFolder: ['フォルダーを開く…', 'CmdOrCtrl+O'],
  newFile: ['新しいファイル…', 'CmdOrCtrl+N'],
  save: ['保存', 'CmdOrCtrl+S'],
  saveAll: ['全部保存', 'CmdOrCtrl+Alt+S'],
  closeTab: ['タブを閉じる', 'CmdOrCtrl+W'],
  goToFile: ['名前でファイルを開く…', 'CmdOrCtrl+P'],
  findInFolder: ['フォルダーを検索', 'CmdOrCtrl+Shift+F'],
  showFiles: ['ファイルの一覧', 'CmdOrCtrl+Shift+E'],
  split: ['隣にも開く', 'CmdOrCtrl+\\'],
  toNewWindow: ['タブを新しいウィンドウへ', 'CmdOrCtrl+Shift+N'],
  toOtherWindow: ['タブをほかのウィンドウへ', 'CmdOrCtrl+Shift+M'],
  terminal: ['ターミナル', 'CmdOrCtrl+J'],
  commands: ['コマンドを探す…', 'CmdOrCtrl+Shift+P'],
} as const;
type Name = keyof typeof COMMANDS;
export type Doing = Record<Name, () => void>;

const isMac = navigator.platform.startsWith('Mac');
const shown = (key: string): string =>
  isMac
    ? key.replace('CmdOrCtrl', '⌘').replace('Shift', '⇧').replace('Alt', '⌥').replaceAll('+', '')
    : key.replace('CmdOrCtrl', 'Ctrl');
function keyOf(event: KeyboardEvent): string {
  const { ctrlKey, metaKey, shiftKey, altKey, key } = event;
  const parts = [
    (isMac ? metaKey : ctrlKey) && 'CmdOrCtrl',
    shiftKey && 'Shift',
    altKey && 'Alt',
    key.toUpperCase(),
  ];
  return parts.filter(Boolean).join('+');
}

/** ブラウザではできないこと */
const IN_APP: ReadonlySet<Name> = new Set(['terminal', 'toNewWindow', 'toOtherWindow']);
let now: Doing | undefined;
const names = (Object.keys(COMMANDS) as Name[]).filter((name) => isInWindow() || !IN_APP.has(name));
/** ボタンに添えるキー */
export const keysOf = (name: Name): string => shown(COMMANDS[name][1]);
export const commandsOf = (): Command[] =>
  names
    .filter((name) => name !== 'commands')
    .map((name) => ({
      id: name,
      title: COMMANDS[name][0],
      keys: keysOf(name),
      onRun: () => now?.[name](),
    }));

/** `hasKeys` が false のメニューは、キーをターミナルに譲る。Ctrl+W などが、OS のメニューに取られないように */
function showMenu(hasKeys: boolean): void {
  const line = (name: Name) => {
    const [label, key] = COMMANDS[name];
    const onClick = (): void => now?.[name]();
    return hasKeys || name === 'terminal' ? { label, key, onClick } : { label, onClick };
  };
  const between = { role: 'separator' } as const;
  const editing = [
    { role: 'cut', label: '切り取り' },
    { role: 'copy', label: 'コピー' },
    { role: 'paste', label: '貼り付け' },
    { role: 'selectAll', label: '全部選ぶ' },
    between,
  ] as const;
  void setMenu([
    {
      label: 'ファイル',
      items: [
        line('newFile'),
        line('openFolder'),
        between,
        line('save'),
        line('saveAll'),
        between,
        line('closeTab'),
        { role: 'quit', label: '終わる' },
      ],
    },
    {
      label: '編集',
      items: [...(hasKeys ? editing : []), line('findInFolder')],
    },
    {
      label: '表示',
      items: [
        line('commands'),
        line('goToFile'),
        between,
        line('showFiles'),
        line('split'),
        line('toNewWindow'),
        line('toOtherWindow'),
        line('terminal'),
        { role: 'fullscreen', label: '全画面' },
      ],
    },
  ]);
}
let hasKeys = true;
function give(keys: boolean): void {
  // Mac のメニューのキーは ⌘ なので、ターミナルとぶつからない
  if (isMac || !isInWindow() || keys === hasKeys) return;
  hasKeys = keys;
  showMenu(keys);
}
export const keysOff = (): void => give(false);
export const keysOn = (): void => give(true);

/** 片付ける関数を返す */
export function addKeys(doing: Doing): () => void {
  now = doing;
  if (isInWindow()) {
    showMenu(hasKeys);
    return () => {};
  }
  const hear = (event: KeyboardEvent): void => {
    const pressed = keyOf(event);
    const name = names.find((one) => COMMANDS[one][1] === pressed);
    if (name === undefined) return;
    event.preventDefault();
    doing[name]();
  };
  addEventListener('keydown', hear, true);
  return () => removeEventListener('keydown', hear, true);
}
