/** Installs the package as it is published, and makes an app of the small web app in sample/ with it. */
import { mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

import { programIn } from '../../src/index';

const PACKAGE = join(import.meta.dir, '../..');
const SAMPLE = join(import.meta.dir, '../sample');
const BUN = process.execPath;
const LONGEST = 150_000;
export const ID = 'io.example.sample';
/** What the app has in the menu of a file. */
export const ENTRY = 'Try it & more';

/** What the window says in a language that it does not know by itself. */
export const TEXTS = {
  close: { nl: 'Sluiten' },
  cancel: { nl: 'Annuleren' },
  unsaved: { nl: 'Niet opgeslagen wijzigingen gaan verloren.' },
  frozen: { nl: 'De app reageert niet.' },
  wait: { nl: 'Wachten' },
  reload: { nl: 'Opnieuw laden' },
};

/** As Partner Center would say it. */
export const STORE = {
  name: 'okeru.Sample',
  publisher: 'CN=okeru store test',
  publisherName: 'Example',
  languages: ['ja', 'en-us'],
};

export type Made = {
  /** For all that the test writes. It goes away with the app. */
  readonly folder: string;
  /** What `pack` wrote: the program, or the app of a Mac. */
  readonly app: string;
  readonly program: string;
  /** Where the app stores things. */
  readonly kept: string;
  /** What the app is opened with. Another program that opens it has to have the same. */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** What the command said. */
  readonly run: (...args: string[]) => Promise<string>;
  /** Where the command says that the app is. */
  readonly cli: (...args: string[]) => Promise<string>;
  readonly open: (...files: string[]) => Bun.Subprocess;
  /** The same for a program that lies elsewhere. */
  readonly openAt: (program: string, ...files: string[]) => Bun.Subprocess;
  /** What it says goes into the file `log`. */
  readonly openLogged: (log: string, program: string, ...files: string[]) => Bun.Subprocess;
  readonly [Symbol.asyncDispose]: () => Promise<void>;
};

/**
 * `allow`: what the app says that it uses. `env`: what the app is opened with besides. `manifest`: what it says of itself besides.
 * `more`: for the command that makes it, in that folder.
 */
export async function make(
  allow: readonly string[] = [],
  env: Readonly<Record<string, string>> = {},
  manifest: Readonly<Record<string, unknown>> = {},
  more: (folder: string) => readonly string[] = () => [],
): Promise<Made> {
  const folder = await mkdtemp(join(tmpdir(), 'okeru-webview-'));
  const page = join(folder, 'page');
  await Bun.build({ entrypoints: [join(SAMPLE, 'index.html')], outdir: page });
  await Bun.write(join(page, 'other.html'), Bun.file(join(page, 'index.html')));
  await Promise.all([
    Bun.write(join(page, 'icon.png'), Bun.file(join(SAMPLE, 'icon.png'))),
    Bun.write(
      join(page, 'manifest.webmanifest'),
      JSON.stringify({
        ...((await Bun.file(join(SAMPLE, 'manifest.webmanifest')).json()) as object),
        ...manifest,
      }),
    ),
    Bun.write(join(page, 'letters.txt'), 'abcdefghijklmnopqrstuvwxyz'),
    Bun.write(
      join(folder, 'okeru.config.ts'),
      `export default { webview: { fileMenu: [{ name: { en: '${ENTRY}', ja: '見本' }, url: './index.html?from=files', files: ['.okerusample', '.txt'] }], texts: ${JSON.stringify(TEXTS)}, installer: { store: ${JSON.stringify(STORE)} } } };`,
    ),
    Bun.write(join(folder, 'package.json'), '{ "private": true, "version": "1.2.3" }'),
  ]);
  const file = join(folder, 'package.tgz');
  await Bun.$`${BUN} pm pack --cwd ${PACKAGE} --filename ${file} --quiet`.quiet();
  await Bun.$`${BUN} add ${file}`.cwd(folder).quiet();
  const path = join(folder, 'node_modules/@okeru/webview/dist/cli.js');
  const run = (...args: string[]): Promise<string> =>
    Bun.$`${BUN} ${path} ${args}`.cwd(folder).text();
  const cli = async (...args: string[]): Promise<string> => {
    const said = await run(...args);
    return join(folder, said.replace(/ is ready to .*\s*$/u, ''));
  };
  const app = await cli(
    'page',
    '--id',
    ID,
    '--out',
    'app',
    // Not the name of the app: a Mac has a command `sample` of its own
    '--command',
    'notes',
    ...allow.flatMap((what) => ['--allow', what]),
    ...more(folder),
  );
  const program = programIn(app);

  // What the page stores goes with the folder. A Mac has one place for it
  const data = join(folder, 'data');
  const own = {
    ...process.env,
    ...env,
    XDG_DATA_HOME: data,
    XDG_CONFIG_HOME: join(folder, 'config'),
    XDG_RUNTIME_DIR: folder,
    LOCALAPPDATA: data,
  };
  const kept =
    process.platform === 'darwin'
      ? join(homedir(), 'Library/Application Support', ID)
      : join(data, ID);
  const opened: Bun.Subprocess[] = [];
  const begin = (command: string[], says: 'inherit' | Bun.BunFile): Bun.Subprocess => {
    const one = Bun.spawn(command, { stdio: ['ignore', 'inherit', says], env: own });
    opened.push(one);
    return one;
  };
  const openAt = (where: string, ...files: string[]): Bun.Subprocess =>
    begin([where, ...files], 'inherit');
  return {
    folder,
    app,
    program,
    kept,
    env: own,
    run,
    cli,
    openAt,
    openLogged: (log, where, ...files) => begin([where, ...files], Bun.file(log)),
    open: (...files) => openAt(program, ...files),
    async [Symbol.asyncDispose]() {
      opened.forEach((one) => one.kill());
      await Promise.all(opened.map((one) => one.exited));
      await removed(folder, 20);
      await removed(kept, 20);
    },
  };
}

/** The web view of Windows is a program of its own, and lets go of its files a little later. */
async function removed(path: string, left: number): Promise<void> {
  try {
    await rm(path, { recursive: true, force: true });
  } catch (error) {
    if (left === 0) {
      // What is left lies among what is temporary, and says nothing of the app
      console.error(`okeru-webview: ${path} is still in use: ${String(error)}`);
      return;
    }
    await Bun.sleep(1000);
    await removed(path, left - 1);
  }
}

/** What the page wrote into the file, once `isIt` holds. */
export async function found<T>(
  path: string,
  isIt: (said: object) => said is T & object,
): Promise<T> {
  const end = Date.now() + LONGEST;
  // oxlint-disable-next-line no-restricted-syntax -- いつ書かれるか分からないので、書かれるまで待つ
  while (Date.now() < end) {
    // oxlint-disable-next-line no-await-in-loop -- 窓が書くのを待つ
    const text = await Bun.file(path).text();
    const said: unknown = text.startsWith('{') ? JSON.parse(text) : undefined;
    if (typeof said === 'object' && said !== null) {
      if ('error' in said) throw new Error(`the page says: ${String(said.error)}`);
      if (isIt(said)) return said;
    }
    // oxlint-disable-next-line no-await-in-loop -- 同上
    await Bun.sleep(100);
  }
  throw new Error(`the page did not write it. The file has: ${await Bun.file(path).text()}`);
}

/** It ends by itself, and without an error. */
export async function ends(app: Bun.Subprocess): Promise<boolean> {
  const timer = setTimeout(() => app.kill(), LONGEST);
  const code = await app.exited;
  clearTimeout(timer);
  // A crash, an error of its own, or the `kill` above
  if (code !== 0) console.error(`okeru-webview: it ended with ${app.signalCode ?? code}`);
  return code === 0;
}
