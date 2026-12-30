/** While the app is being made: when the maker writes in one of its crates, it is built again. */
import { relative, sep } from 'node:path';

/** The part of Vite that is used here. */
export type Serving = {
  watcher: {
    add: (path: string) => unknown;
    on: (event: 'all', heard: (what: string, path: string) => void) => unknown;
  };
  moduleGraph: { invalidateAll: () => void };
  ws: {
    send: (message: object) => void;
    on: (event: 'connection', heard: () => void) => unknown;
  };
};
type Work = {
  /** Who says so when something is wrong. */
  plugin: string;
  /** What is wrong already. */
  trouble?: string | undefined;
  /** Where to look. Asked again after each build, for one crate may take another. */
  folders: () => readonly string[];
  /** Gives whether the page has to be loaded again. */
  build: () => Promise<boolean>;
};

/** How long nothing more is written before it is built. An editor may write several files at once. */
const REST = 50;

export const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export function buildAgain(server: Serving, { plugin, folders, build, ...told }: Work): void {
  let { trouble } = told;
  let isBuilding = false;
  let isWanted = false;
  const watched = new Set<string>();
  const watch = (): void => {
    folders()
      .filter((folder) => !watched.has(folder))
      .forEach((folder) => {
        watched.add(folder);
        server.watcher.add(folder);
      });
  };
  /** Vite shows this over the page. */
  const show = (): void => {
    if (trouble === undefined) return;
    server.ws.send({ type: 'error', err: { message: trouble, stack: '', plugin } });
  };
  const go = async (): Promise<void> => {
    if (isBuilding) {
      isWanted = true;
      return;
    }
    isBuilding = true;
    isWanted = false;
    try {
      const isNew = await build();
      const wasWrong = trouble !== undefined;
      trouble = undefined;
      if (isNew || wasWrong) {
        server.moduleGraph.invalidateAll();
        server.ws.send({ type: 'full-reload' });
      }
    } catch (error) {
      // The one before stays
      trouble = reasonOf(error);
      show();
    }
    watch();
    isBuilding = false;
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- 組み立てている間に、また保存されることがある
    if (isWanted) await go();
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  server.watcher.on('all', (_, path) => {
    const isOwn = folders().some((folder) => {
      const [first] = relative(folder, path).split(sep);
      return first !== undefined && !['..', '', 'target', 'node_modules'].includes(first);
    });
    if (!isOwn) return;
    clearTimeout(timer);
    timer = setTimeout(() => void go(), REST);
  });
  // A page that is opened later has not heard it
  server.ws.on('connection', show);
  watch();
}
