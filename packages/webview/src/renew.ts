/** While the app is being made: when the maker writes in the crate of the helper, it is built again and takes the place of the one before. */
import { copyFile, rename } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';

import { ENDING } from './about';
import { prepared } from './helperTypes';
import { tell } from './model/options';

/** The part of Vite that is used here. */
export type Serving = {
  watcher: {
    add: (path: string) => unknown;
    on: (event: 'all', heard: (what: string, path: string) => void) => unknown;
  };
  moduleGraph: { invalidateAll: () => void };
  ws: { send: (message: object) => void };
};
type Helper = {
  /** The folder of the crate. */
  crate: string;
  /** That of the app, where the module goes. */
  folder: string;
  /** Where the program lies in the app that is open. */
  beside: string;
};

/** How long nothing more is written before it is built. An editor may write several files at once. */
const REST = 50;

/** One that runs cannot be written over on Windows, but it can be called something else. */
async function put(program: string, beside: string, number: number): Promise<void> {
  const now = join(dirname(beside), `helper-${String(number)}${ENDING}`);
  await copyFile(program, now);
  await rename(beside, `${now}.old`);
  try {
    await rename(now, beside);
  } catch (error) {
    await rename(`${now}.old`, beside);
    throw error;
  }
}

export function renewing(server: Serving, { crate, folder, beside }: Helper): void {
  let count = 0;
  let isBuilding = false;
  let isWanted = false;
  let wasWrong = false;
  const build = async (): Promise<void> => {
    try {
      const made = await prepared(crate, folder, true);
      if (made === undefined) return;
      count += 1;
      await put(made.program, beside, count);
      tell(
        made.isKnown ? 'the helper is new' : 'the helper is built. Open the app again to use it',
      );
      // Its functions are others, or the page still shows what was wrong
      if (made.isChanged || wasWrong) {
        server.moduleGraph.invalidateAll();
        server.ws.send({ type: 'full-reload' });
      }
      wasWrong = false;
    } catch (error) {
      wasWrong = true;
      const message = error instanceof Error ? error.message : String(error);
      // The one before stays. Vite shows this over the page
      server.ws.send({ type: 'error', err: { message, stack: '', plugin: 'okeru-webview' } });
    }
  };
  const go = async (): Promise<void> => {
    if (isBuilding) {
      isWanted = true;
      return;
    }
    isBuilding = true;
    isWanted = false;
    await build();
    isBuilding = false;
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- 組み立てている間に、また保存されることがある
    if (isWanted) await go();
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  server.watcher.on('all', (_, path) => {
    const [first] = relative(crate, path).split(sep);
    if (first === undefined || first === '..' || first === 'target') return;
    clearTimeout(timer);
    timer = setTimeout(() => void go(), REST);
  });
  server.watcher.add(crate);
}
