/**
 * `okeru-webview dev`: runs the Vite of whoever makes the app, and shows its page in the window of the app. The window asks the server
 * for all that it would find in `page/` (`host/src/dev.rs`), so the page has its real address and all that the window adds. What opens
 * is an app of its own, among what is temporary: nothing of it is in the one that is handed out.
 */
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { Serving } from '../../pwa/src/again';
import { isIn } from '../../pwa/src/isIn';
import type { Manifest } from '../../pwa/src/manifest';
import { manifestFrom } from '../../pwa/src/model/manifest';
import { jsonIn, read } from '../../pwa/src/model/read';
import { usualEnv } from '../../pwa/src/rust';
import { type Resolved, wasmPart } from '../../pwa/src/viteWasm';
import { MARK } from './about';
import { toldIn } from './configFile';
import { MODULE, prepared } from './helperTypes';
import { helperIn, pack, programIn } from './index';
import { aboutIn, aboutOf } from './model/about';
import { PagePath } from './model/names';
import { tell } from './model/options';
import type { PackOptions } from './options';
import { letIn } from './policy';
import { renewing } from './renew';
import { notOpened, run } from './run';
import { removed } from './test/copy';
import { NAME } from './vite';

/** The part of Vite this uses, written here so that Vite is not a dependency. */
type Server = Serving & {
  config: {
    root: string;
    base: string;
    configFile?: string | undefined;
    plugins: readonly { name: string; api?: Partial<PackOptions> }[];
    server: { https?: unknown };
  };
  listen: () => Promise<unknown>;
  printUrls: () => void;
  close: () => Promise<void>;
};
type Vite = { createServer: (config: object) => Promise<Server> };

async function viteOf(folder: string): Promise<Vite> {
  let path: string;
  try {
    path = createRequire(join(folder, 'package.json')).resolve('vite');
  } catch (error) {
    throw new Error(`there is no Vite in ${folder}, and \`dev\` runs it. Add it first`, {
      cause: error,
    });
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Vite の型は依存に入れない。使う所だけを上に書いた
  return (await import(pathToFileURL(path).href)) as Vite;
}

/** The page has to be told it before the server runs, so the system cannot choose it then. */
async function freePort(): Promise<number> {
  const server = createServer();
  const { promise, resolve: listens, reject } = Promise.withResolvers<unknown>();
  server.once('error', reject).listen(0, '127.0.0.1', () => listens(undefined));
  await promise;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 上で TCP で待っているので、文字列や null にはならない
  const { port } = server.address() as AddressInfo;
  // The place is free at once
  server.close();
  return port;
}

/** Puts what the app says of itself where `pack()` looks for it. Vite answers with the first page for what is not there. */
async function layAt(page: string, address: string): Promise<void> {
  const get = async (path: string): Promise<Uint8Array | undefined> => {
    const answer = await fetch(new URL(path, address));
    const isPage = answer.headers.get('content-type')?.startsWith('text/html') === true;
    return answer.ok && !isPage ? new Uint8Array(await answer.arrayBuffer()) : undefined;
  };
  const lay = async (path: string, bytes: Uint8Array | undefined): Promise<void> => {
    if (bytes === undefined) return;
    await mkdir(dirname(join(page, path)), { recursive: true });
    await writeFile(join(page, path), bytes);
  };
  const names = ['manifest.webmanifest', 'manifest.json'];
  const found = await Promise.all(names.map((name) => get(name)));
  const at = found.findIndex((bytes) => bytes !== undefined);
  const bytes = found[at];
  await lay('index.html', new Uint8Array());
  if (bytes === undefined) return;
  await lay(names[at] ?? '', bytes);
  const { icons = [] }: Manifest =
    manifestFrom(jsonIn(new TextDecoder().decode(bytes))).manifest ?? {};
  const paths = icons.flatMap(({ src }) => {
    const path = read(PagePath, decodeURIComponent(src).replace(/^(?:\.?\/)+/u, ''));
    return path?.endsWith('.png') === true ? [path] : [];
  });
  await Promise.all([...new Set(paths)].map(async (path) => lay(path, await get(path))));
}

/** Only here does an app come to know of a server. */
async function pointTo(app: string, port: number): Promise<void> {
  const isMac = app.endsWith('.app');
  const inside = isMac ? join(app, 'Contents/Resources') : dirname(app);
  await writeFile(
    join(inside, MARK),
    JSON.stringify(aboutOf({ ...(await aboutIn(inside)), dev: port })),
  );
  if (!isMac) return;
  // Without it a Mac lets the page connect to nothing that is not encrypted, and Vite could not tell it what has changed
  const plist = join(app, 'Contents/Info.plist');
  const text = await readFile(plist, 'utf8');
  const TRANSPORT = '<key>NSAppTransportSecurity</key><dict>';
  const own = '<key>NSAllowsLocalNetworking</key><true/>';
  const changed = text.includes(TRANSPORT)
    ? // The app has some of its own. Where all is let in, another line would take that back
      text.replace(TRANSPORT, (head) =>
        text.includes('NSAllowsArbitraryLoads') ? head : head + own,
      )
    : text.replace('<plist version="1.0"><dict>', (head) => `${head}${TRANSPORT}${own}</dict>`);
  await writeFile(plist, changed);
  await run('codesign', '--force', '--sign', '-', app);
}

/** Gives the exit code once the person has closed the app. */
export async function develop(path: string, said: Partial<PackOptions> = {}): Promise<number> {
  // On Windows a folder can have a short name too (`RUNNER~1`), and Vite refuses what lies in it by its long one
  const folder = await realpath(resolve(path)).catch(() => resolve(path));
  const { createServer: createVite } = await viteOf(folder);
  const port = await freePort();
  let target: string | undefined;
  const wasm = wasmPart(`${NAME}:dev`, tell);
  const { optimizeDeps, server: watching } = wasm.settings();
  const server = await createVite({
    root: folder,
    optimizeDeps: { exclude: [MODULE, ...optimizeDeps.exclude] },
    server: {
      host: '127.0.0.1',
      port,
      strictPort: true,
      open: false,
      watch: {
        ignored: [
          (one: string) => target !== undefined && isIn(one, target),
          ...watching.watch.ignored,
        ],
      },
      // The page has another address, by which it would not find the server
      hmr: { protocol: 'ws', host: 'localhost', clientPort: port },
    },
    plugins: [
      {
        name: `${NAME}:dev`,
        // Only where neither okeru() nor webview() is in the settings of Vite
        async configResolved(config: Resolved & { root: string; configFile?: string }) {
          const { root, configFile } = config;
          await wasm.prepare(configFile === undefined ? root : dirname(configFile), config);
        },
        configureServer: wasm.serve,
        transformIndexHtml: (page: string): string =>
          letIn(page, {
            'connect-src': `ws://localhost:${String(port)}`,
            'script-src': "'unsafe-inline'",
            'style-src': "'unsafe-inline'",
          }),
      },
    ],
  });
  const temporary = await mkdtemp(join(tmpdir(), 'okeru-dev-'));
  try {
    const { base, plugins, server: how, root, configFile } = server.config;
    if (how.https !== undefined && how.https !== false)
      throw new Error(
        '`dev` needs a server without `server.https`. The page counts as secure without it',
      );
    if (base !== '/') throw new Error(`\`base\` is ${base}, but in the window the app is at /`);
    const given = plugins.find(({ name }) => name === NAME)?.api ?? {};
    // What is being made has no newer version
    const own = configFile === undefined ? root : dirname(configFile);
    const { update: _, ...told } = await toldIn(own, { ...given, ...said });
    const { helper } = told;
    const made = helper === undefined ? undefined : await prepared(helper, own, true);
    if (made !== undefined) target = dirname(dirname(made.program));
    await server.listen();
    const page = join(temporary, 'page');
    await layAt(page, `http://127.0.0.1:${String(port)}/`);
    // What it stores while it is being made is not that of the real app, and both can be open at once
    const app = await pack({
      ...told,
      ...(made === undefined ? {} : { helper: made.program }),
      id: `${told.id}.dev`,
      page,
      outdir: join(temporary, 'app'),
    });
    await pointTo(app, port);
    if (helper !== undefined && made !== undefined)
      renewing(server, {
        crate: helper,
        folders: made.folders,
        folder: own,
        beside: helperIn(app),
      });
    server.printUrls();
    tell('the page is in the window of the app. Close it to end');
    const child = spawn(programIn(app), {
      env: usualEnv(),
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    const { promise, resolve: ended, reject } = Promise.withResolvers<number>();
    child
      .once('error', (error) => {
        reject(notOpened(error));
      })
      .once('close', (code) => ended(code ?? 0));
    const end = (): void => void child.kill();
    process.once('SIGINT', end).once('SIGTERM', end);
    return await promise;
  } finally {
    await server.close();
    await removed(temporary);
  }
}
