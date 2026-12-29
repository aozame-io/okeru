import { FileIcon, FolderIcon } from '@najimu/icons/react';
import { Tree, type TreeItem } from '@najimu/ui/react';
import { useMemo, useSyncExternalStore } from 'react';

import * as desk from './desk';

/** 開いたフォルダーの木。中は、開いたときに読む */
export function Files() {
  const { folder, listed, expanded, groups, focused, open } = useSyncExternalStore(
    desk.subscribe,
    desk.get,
  );
  const items = useMemo(() => {
    const inside = (path: string): TreeItem[] =>
      (listed.get(path) ?? []).map((one) =>
        one.kind === 'file'
          ? { id: one.path, title: one.name, icon: <FileIcon /> }
          : {
              id: one.path,
              title: one.name,
              icon: <FolderIcon />,
              children: inside(one.path),
              loading: !listed.has(one.path),
            },
      );
    return inside('');
  }, [listed]);
  const shown = groups.find(({ id }) => id === focused)?.shown;
  return (
    <Tree
      label={folder?.name ?? ''}
      items={items}
      expanded={expanded}
      onExpand={(all, id) => void desk.expand(all, id)}
      selected={shown !== undefined && open.has(shown) ? shown : undefined}
      onSelect={(path) => {
        const isFolder = [...listed.values()]
          .flat()
          .some((one) => one.path === path && one.kind === 'directory');
        if (!isFolder) void desk.openFile(path);
      }}
      empty="まだ何も無いよ"
    />
  );
}
