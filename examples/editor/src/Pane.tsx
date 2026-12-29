import { EditorView } from '@codemirror/view';
import { CloseIcon } from '@najimu/icons/react';
import { Empty, IconButton, Tab, TabList } from '@najimu/ui/react';
import { useEffect, useRef, useSyncExternalStore } from 'react';

import * as desk from './desk';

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
    own.focus();
    return () => document.hide(own);
  }, [document]);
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

  return (
    <section
      className="pane"
      aria-label={shown ?? 'エディター'}
      data-focused={focused === id}
      onFocus={() => desk.focus(id)}
    >
      {/* Najimu の Tabs には、閉じるボタンと未保存の印がまだ無い（頼んである）。それまでは TabList と Tab を並べる */}
      <TabList aria-label="開いているファイル" className="tabs">
        {tabs.map((path) => (
          <span key={path} className="tab">
            <Tab
              selected={path === shown}
              title={path}
              onClick={() => void desk.openFile(path, undefined, id)}
              onAuxClick={(event) => {
                if (event.button === 1) desk.closeTab(id, path);
              }}
            >
              {path.split('/').pop()}
              {unsaved.has(path) && <span aria-label="未保存"> ●</span>}
            </Tab>
            <IconButton
              icon={<CloseIcon />}
              label={`${path} を閉じる`}
              size="s"
              tabIndex={-1}
              onClick={() => desk.closeTab(id, path)}
            />
          </span>
        ))}
      </TabList>
      {document === undefined ? (
        <Empty title="ファイルを選んでね" />
      ) : (
        <div key={shown} ref={place} className="editor" />
      )}
    </section>
  );
}
