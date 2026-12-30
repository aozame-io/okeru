import { EditorView } from '@codemirror/view';
import { DocumentTabs, Empty, TabPanel } from '@najimu/ui/react';
import { useEffect, useRef, useSyncExternalStore } from 'react';

import * as desk from './desk';
import { idOf, listOf, pathOf } from './windows';

const nameOf = (path: string): string => path.split('/').pop() ?? path;

/** タブと、選んだファイルのエディター */
export function Pane({ group }: { group: desk.Group }) {
  const { unsaved, open, focused, goTo } = useSyncExternalStore(desk.subscribe, desk.get);
  const { id, tabs, shown } = group;
  const place = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(undefined);
  const document = shown === undefined ? undefined : open.get(shown);

  useEffect(() => {
    if (document === undefined || place.current === null) return undefined;
    const own = document.show(place.current);
    view.current = own;
    // 分けた欄が作り直されても、使っていた欄のまま
    if (desk.get().focused === id) own.focus();
    return () => document.hide(own);
  }, [document, id]);
  useEffect(() => {
    const own = view.current;
    if (own === undefined || goTo === undefined || focused !== id || goTo.path !== shown) return;
    const line = own.state.doc.line(Math.min(goTo.line, own.state.doc.lines));
    const from = Math.min(line.from + goTo.column, line.to);
    const to = Math.min(from + goTo.length, line.to);
    own.dispatch({
      selection: { anchor: from, head: to },
      effects: EditorView.scrollIntoView(from, { y: 'center' }),
    });
    own.focus();
    desk.arrived();
  }, [goTo, focused, id, shown, document]);

  const list = listOf(id);
  const selected = shown === undefined ? undefined : idOf(id, shown);
  // 同じ名前のファイルを並べたときは、フォルダーも見せる
  const isDouble = (path: string): boolean =>
    tabs.some((other) => other !== path && nameOf(other) === nameOf(path));

  return (
    <section
      className="pane"
      aria-label={shown ?? 'エディター'}
      data-focused={focused === id}
      onFocus={() => desk.focus(id)}
    >
      <DocumentTabs
        id={list}
        label="開いているファイル"
        items={tabs.map((path) => ({
          id: idOf(id, path),
          title: isDouble(path) ? path : nameOf(path),
          unsaved: unsaved.has(path),
        }))}
        selected={selected}
        onSelect={(tab) => void desk.openFile(pathOf(tab), undefined, id)}
        onClose={(tab) => desk.closeTab(id, pathOf(tab))}
      />
      {document === undefined || selected === undefined ? (
        <Empty title="ファイルを選んでね" />
      ) : (
        <TabPanel tabs={list} selected={selected}>
          <div key={shown} ref={place} className="editor" />
        </TabPanel>
      )}
    </section>
  );
}
