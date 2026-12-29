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

let now: Doing | undefined;
const names = Object.keys(COMMANDS) as Name[];
export const commandsOf = (): Command[] =>
  names
    .filter((name) => name !== 'commands')
    .map((name) => ({
      id: name,
      title: COMMANDS[name][0],
      keys: shown(COMMANDS[name][1]),
      onRun: () => now?.[name](),
    }));

/** 片付ける関数を返す */
export function addKeys(doing: Doing): () => void {
  now = doing;
  if (isInWindow()) {
    const line = (name: Name) => {
      const [label, key] = COMMANDS[name];
      return { label, key, onClick: () => now?.[name]() };
    };
    const between = { role: 'separator' } as const;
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
        items: [
          { role: 'cut', label: '切り取り' },
          { role: 'copy', label: 'コピー' },
          { role: 'paste', label: '貼り付け' },
          { role: 'selectAll', label: '全部選ぶ' },
          between,
          line('findInFolder'),
        ],
      },
      {
        label: '表示',
        items: [
          line('commands'),
          line('goToFile'),
          between,
          line('showFiles'),
          line('split'),
          { role: 'fullscreen', label: '全画面' },
        ],
      },
    ]);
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
