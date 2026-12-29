/**
 * `@okeru/webview/test`: opens an app in its real window, and uses it from a test. It works with every test runner, and in the
 * same way on macOS, Windows and Linux. The test uses a copy of the app: what is handed out has no way in.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve as absolute } from 'node:path';

import { copyOf, isMac, removed, whole } from './test/copy';
import { Link } from './test/link';
import type { Page } from './test/page';

export type Options = {
  /** What `pack()` or `okeru-webview` made, such as `native`, or the `.app` in it. */
  app: string;
  /** Files to open the app with, each in a window of its own. */
  files?: readonly string[];
  env?: Readonly<Record<string, string>>;
  /** How long a window may take to be there, in milliseconds (30000). */
  timeout?: number;
};

/** The app of the test, and its windows. `await using` closes it at the end. */
class App {
  readonly #child: ChildProcess;
  readonly #link: Link;
  readonly #clear: () => Promise<void>;
  /** Its exit code, once it has ended by itself: `null` when the test ended it. */
  readonly ended: Promise<number | null>;
  /** @internal */
  constructor(child: ChildProcess, link: Link, clear: () => Promise<void>) {
    this.#child = child;
    this.#link = link;
    this.#clear = clear;
    this.ended = new Promise((resolve) => {
      child.once('close', resolve);
    });
  }
  /** The next window that the test has not had yet. The first time, it is the one that the app begins with. */
  window(): Promise<Page> {
    return this.#link.window();
  }
  /** What the person chooses in the next dialog to open or to save a file. Without paths, and without this, they press Cancel. */
  choose(...paths: readonly string[]): void {
    this.#link.chosen.next.push(paths.map((path) => absolute(path)));
  }
  async close(): Promise<void> {
    this.#child.kill();
    await this.ended;
    await this.#clear();
  }
  [Symbol.asyncDispose](): Promise<void> {
    return this.close();
  }
}
export type { App };

/** What macOS answers on a Mac with Intel: EBADARCH, which Node has no name for. */
const WRONG_MAC = -86;
const FOR_APPLE = 'this app opens only on Macs with Apple silicon, and this one has Intel';

/** Opens a copy of the app in its real window. A Linux without a screen needs `xvfb-run -a` before the test. */
export async function open({ app, files = [], env = {}, timeout = 30_000 }: Options): Promise<App> {
  const folder = await mkdtemp(join(tmpdir(), 'okeru-test-'));
  const link = new Link(timeout);
  const own = ['Application Support', 'WebKit', 'Caches'].map((name) =>
    join(homedir(), 'Library', name),
  );
  const address = await link.listen();
  const kept: string[] = [folder];
  const clear = async (): Promise<void> => {
    link.end();
    await Promise.all(kept.map((path) => removed(path)));
  };
  try {
    const copy = await copyOf(await whole(absolute(app)), folder, address);
    if (isMac) kept.push(...own.map((place) => join(place, copy.id)));
    const paths = files.map((file) => absolute(file));
    const child = spawn(copy.program, paths, {
      stdio: ['ignore', 'inherit', 'inherit'],
      env: {
        ...process.env,
        XDG_DATA_HOME: join(folder, 'data'),
        XDG_CONFIG_HOME: join(folder, 'config'),
        LOCALAPPDATA: join(folder, 'data'),
        ...env,
      },
    });
    const { promise, resolve, reject } = Promise.withResolvers<unknown>();
    child.once('spawn', resolve).once('error', (error: NodeJS.ErrnoException) => {
      reject(error.errno === WRONG_MAC ? new Error(FOR_APPLE, { cause: error }) : error);
    });
    await promise;
    const opened = new App(child, link, clear);
    // Whoever waits for the page would wait for ever
    child.once('close', () => link.end());
    return opened;
  } catch (error) {
    await clear();
    throw error;
  }
}

export type { Page } from './test/page';
