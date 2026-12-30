import {
  ColumnsIcon,
  FilePlusIcon,
  FolderOpenIcon,
  SaveIcon,
  SearchIcon,
} from '@najimu/icons/react';
import {
  Button,
  CommandPalette,
  Dialog,
  DialogActions,
  DragArea,
  Empty,
  FormField,
  Notice,
  PanelHeader,
  Splitter,
  TextField,
  ToolButton,
} from '@najimu/ui/react';
import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

import { addKeys, commandsOf, type Doing, keysOf } from './commands';
import * as desk from './desk';
import { Files } from './Files';
import { canOpenFolder, isInApp } from './folder';
import { isPart } from './kept';
import { Pane } from './Pane';
import { SearchPanel } from './SearchPanel';
import { TerminalPanel } from './TerminalPanel';
import * as windows from './windows';

export function App() {
  const { folder, files, read, groups, unsaved, problem, focused, shell, showsShell } =
    useSyncExternalStore(desk.subscribe, desk.get);
  const [side, setSide] = useState<'files' | 'search' | undefined>(
    // 切り離したウィンドウは、まずファイルだけを見せる
    isPart ? undefined : 'files',
  );
  const [asked, setAsked] = useState<'file' | 'command' | 'name'>();
  const [widths, setWidths] = useState({ side: 28, first: 50, above: 65 });
  const [first, second] = groups;
  const at = groups.find(({ id }) => id === focused)?.shown;

  useEffect(() => {
    const doing: Doing = {
      openFolder: () => void desk.openFolder(),
      newFile: () => setAsked('name'),
      save: () => void desk.save(),
      saveAll: () => void desk.saveAll(),
      closeTab: () => {
        const path = desk.shown()?.path;
        if (path !== undefined) desk.closeTab(desk.get().focused, path);
      },
      goToFile: () => setAsked('file'),
      findInFolder: () => {
        // 欄が見えてからでないと、カーソルを置けない
        flushSync(() => setSide('search'));
        document.querySelector<HTMLElement>('#words')?.focus();
      },
      showFiles: () => setSide('files'),
      split: desk.split,
      toNewWindow: () => void windows.toNewWindow(),
      toOtherWindow: () => void windows.toOtherWindow(),
      terminal: desk.toggleTerminal,
      commands: () => setAsked('command'),
    };
    return addKeys(doing);
  }, []);
  useEffect(() => {
    const mark = unsaved.size > 0 ? '● ' : '';
    document.title = `${mark}${[at, folder?.name ?? 'エディター'].filter(Boolean).join(' — ')}`;
  }, [at, folder, unsaved]);

  const panes =
    second === undefined ? (
      <Pane group={first!} />
    ) : (
      <Splitter
        label="左のファイル"
        value={widths.first}
        min={20}
        max={80}
        onChange={(value) => setWidths({ ...widths, first: value })}
        first={<Pane group={first!} />}
        second={<Pane group={second} />}
      />
    );
  const editors = (
    <DragArea
      className="panes"
      onMove={windows.onMove}
      {...(isInApp ? { transfer: windows.transfer } : {})}
    >
      {panes}
    </DragArea>
  );
  const withBelow = (above: ReactNode, below: ReactNode): ReactNode =>
    below === false ? (
      above
    ) : (
      <Splitter
        label="エディター"
        vertical
        value={widths.above}
        min={20}
        max={85}
        onChange={(value) => setWidths({ ...widths, above: value })}
        first={above}
        second={below}
      />
    );

  const withSide = (aside: ReactNode, main: ReactNode): ReactNode =>
    side === undefined ? (
      <main className="main">{main}</main>
    ) : (
      <Splitter
        label="横の欄"
        value={widths.side}
        min={12}
        max={50}
        onChange={(value) => setWidths({ ...widths, side: value })}
        first={aside}
        second={main}
      />
    );

  return (
    <div className="app">
      {problem !== undefined && (
        <Notice tone="danger" alert onClose={desk.forgetProblem}>
          {problem}
        </Notice>
      )}
      {folder === undefined ? (
        <main className="start">
          <Empty
            title={isPart ? 'タブを待っています' : 'フォルダーを開いてね'}
            actions={
              canOpenFolder &&
              !isPart && (
                <Button emphasis="strong" size="l" onClick={() => void desk.openFolder()}>
                  フォルダーを開く
                </Button>
              )
            }
          >
            {canOpenFolder
              ? 'その中のファイルだけを読み書きするよ。'
              : 'このブラウザはフォルダーを開けないんだ。アプリか、Chrome か Edge で使ってね。'}
          </Empty>
        </main>
      ) : (
        withSide(
          <aside className="side">
            <PanelHeader>
              <strong className="name">{folder.name}</strong>
              <ToolButton
                icon={<FolderOpenIcon />}
                label="ファイル"
                pressed={side === 'files'}
                onClick={() => setSide('files')}
              />
              <ToolButton
                icon={<SearchIcon />}
                label="フォルダーを検索"
                pressed={side === 'search'}
                onClick={() => setSide('search')}
              />
              <ToolButton
                icon={<FilePlusIcon />}
                label="新しいファイル"
                onClick={() => setAsked('name')}
              />
              <ToolButton
                icon={<SaveIcon />}
                label="保存"
                disabled={at === undefined || !unsaved.has(at)}
                onClick={() => void desk.save()}
              />
              <ToolButton
                icon={<ColumnsIcon />}
                label="隣にも開く"
                disabled={at === undefined}
                onClick={desk.split}
              />
            </PanelHeader>
            <div className="fill" hidden={side !== 'files'}>
              <Files />
            </div>
            <div className="fill" hidden={side !== 'search'}>
              <SearchPanel />
            </div>
          </aside>,
          withBelow(editors, showsShell && shell !== undefined && <TerminalPanel shell={shell} />),
        )
      )}
      {folder !== undefined && (
        <footer>
          <span>{at ?? folder.name}</span>
          {isInApp && (
            <Button size="s" aria-pressed={showsShell} onClick={desk.toggleTerminal}>
              ターミナル {keysOf('terminal')}
            </Button>
          )}
          <span role="status">
            {read < files.length
              ? `検索の準備 ${read} / ${files.length}`
              : `${files.length} ファイル`}
          </span>
        </footer>
      )}
      <CommandPalette
        open={asked === 'file'}
        onClose={() => setAsked(undefined)}
        title="ファイルを開く"
        searchLabel="ファイルの名前"
        commands={files.map((path) => ({
          id: path,
          title: path,
          onRun: () => void desk.openFile(path),
        }))}
      />
      <CommandPalette
        open={asked === 'command'}
        onClose={() => setAsked(undefined)}
        title="コマンド"
        searchLabel="コマンドを探す"
        commands={commandsOf()}
      />
      <NewFile open={asked === 'name'} onClose={() => setAsked(undefined)} />
    </div>
  );
}

function NewFile({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [path, setPath] = useState('');
  return (
    <Dialog open={open} onClose={onClose} title="新しいファイル">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (path.trim() === '') return;
          onClose();
          void desk.createFile(path.trim());
          setPath('');
        }}
      >
        <FormField label="名前（フォルダーは / で区切る）">
          {(control) => (
            <TextField
              {...control}
              value={path}
              placeholder="src/main.ts"
              onChange={({ currentTarget }) => setPath(currentTarget.value)}
            />
          )}
        </FormField>
        <DialogActions>
          <Button onClick={onClose}>やめる</Button>
          <Button type="submit" emphasis="strong">
            作る
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
