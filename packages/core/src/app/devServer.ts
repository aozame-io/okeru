/**
 * The Vite of whoever makes an app, for the development modes of the packages. The page is shown in the real app, which asks this server for
 * all that it would find in the finished one.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer, type AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { manifestFrom } from '../model/manifest';
import { jsonIn } from '../model/read';
import type { Serving } from '../rust/again';
import { picturesOf } from './manifestIn';
import { letIn } from './policy';

type Places = { root: string; configFile?: string | undefined };
/** The part of Vite this uses, written here so that Vite is not a dependency. `Given` is what else a plugin of ours can have. */
export type DevServer<Given = object> = Serving & {
  config: Places & {
    base: string;
    plugins: readonly ({ name: string } & Given)[];
    server: { https?: unknown };
  };
  listen: () => Promise<unknown>;
  printUrls: () => void;
  close: () => Promise<void>;
};
type Vite<Given> = { createServer: (config: object) => Promise<DevServer<Given>> };

async function viteOf<Given>(folder: string): Promise<Vite<Given>> {
  let path: string;
  try {
    path = createRequire(join(folder, 'package.json')).resolve('vite');
  } catch (error) {
    throw new Error(`there is no Vite in ${folder}, and \`dev\` runs it. Add it first`, {
      cause: error,
    });
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Vite の型は依存に入れない。使う所だけを上に書いた
  return (await import(pathToFileURL(path).href)) as Vite<Given>;
}

/** The folder with the settings of the app: that of vite.config.ts, when there is one. */
export const folderOf = ({ root, configFile }: Places): string =>
  configFile === undefined ? root : dirname(configFile);

/** The page has to be told it before the server runs, so the system cannot choose it then. */
export async function freePort(): Promise<number> {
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

type Wanted = {
  folder: string;
  port: number;
  /** What Vite leaves as it is, and does not put together beforehand. */
  exclude?: readonly string[];
  /** What it does not watch. */
  ignored?: readonly unknown[];
  plugin: { name: string } & Readonly<Record<string, unknown>>;
  /** Where the page hears of changes. Left out, it is this computer as it calls itself. */
  hears?: { host: string; port: number; path: string };
};

/** Does not listen yet. */
export async function devServer<Given = object>({
  folder,
  port,
  exclude = [],
  ignored = [],
  plugin,
  hears = { host: 'localhost', port, path: '' },
}: Wanted): Promise<DevServer<Given>> {
  const vite = await viteOf<Given>(folder);
  const server = await vite.createServer({
    root: folder,
    optimizeDeps: { exclude },
    server: {
      host: '127.0.0.1',
      port,
      strictPort: true,
      open: false,
      watch: { ignored },
      // The page has another address, by which it would not find the server
      hmr: { protocol: 'ws', host: hears.host, clientPort: hears.port, path: hears.path },
    },
    plugins: [
      {
        ...plugin,
        transformIndexHtml: (page: string): string =>
          letIn(page, {
            'connect-src': `ws://${hears.host}:${String(hears.port)}`,
            'script-src': "'unsafe-inline'",
            'style-src': "'unsafe-inline'",
          }),
      },
    ],
  });
  try {
    const { base, server: how } = server.config;
    if (how.https !== undefined && how.https !== false)
      throw new Error(
        '`dev` needs a server without `server.https`. The page counts as secure without it',
      );
    if (base !== '/') throw new Error(`\`base\` is ${base}, but in the app the page is at /`);
  } catch (error) {
    await server.close();
    throw error;
  }
  return server;
}

/** Puts what the app says of itself where `pack()` looks for it. Vite answers with the first page for what is not there. */
export async function layFrom(port: number, page: string): Promise<void> {
  const get = async (path: string): Promise<Uint8Array | undefined> => {
    const answer = await fetch(new URL(path, `http://127.0.0.1:${String(port)}/`));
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
  const paths = picturesOf(manifestFrom(jsonIn(new TextDecoder().decode(bytes))).manifest ?? {});
  await Promise.all([...new Set(paths)].map(async (path) => lay(path, await get(path))));
}
