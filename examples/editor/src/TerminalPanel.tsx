import { CloseIcon } from '@najimu/icons/react';
import { IconButton, PanelHeader } from '@najimu/ui/react';
import { useEffect, useRef } from 'react';

import { keysOff, keysOn } from './commands';
import * as desk from './desk';
import type { Shell } from './terminal';

export function TerminalPanel({ shell }: { shell: Shell }) {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => shell.show(place.current!), [shell]);
  // 見えなくなるときは、欄を離れた知らせが来ない
  useEffect(() => keysOn, []);
  return (
    <section className="pane" aria-label="ターミナル">
      <PanelHeader>
        <strong className="name">ターミナル</strong>
        <IconButton
          icon={<CloseIcon />}
          label="ターミナルを隠す"
          size="s"
          onClick={desk.toggleTerminal}
        />
      </PanelHeader>
      <div ref={place} className="fill" onFocus={keysOff} onBlur={keysOn} />
    </section>
  );
}
