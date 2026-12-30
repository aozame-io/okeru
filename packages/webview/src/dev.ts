/**
 * `okeru-webview dev`: runs the Vite of whoever makes the app, and shows its page in the window of the app. The window asks the server
 * for all that it would find in `page/` (`host/src/host/dev.rs`), so the page has its real address and all that the window adds. What opens
 * is an app of its own, among what is temporary: nothing of it is in the one that is handed out.
 */
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { devServer, folderOf, freePort, layFrom } from '../../core/src/app/devServer';
import { MARK } from '../../core/src/folder';
import { isIn } from '../../core/src/isIn';
import { usualEnv } from '../../core/src/rust/cargo';
import { type Resolved, wasmPart } from '../../core/src/rust/viteWasm';
import { toldIn } from './configFile';
import { MODULE, prepared } from './helperTypes';
import { helperIn, pack, programIn } from './index';
import { aboutIn, aboutOf } from './model/about';
import { tell } from './model/options';
import type { PackOptions } from './options';
import { renewing } from './renew';
import { notOpened, run } from './run';
import { removed } from './test/copy';
import { NAME } from './vite';

/** What webview() in the settings of Vite was given. */
type Given = { api?: Partial<PackOptions> };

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
  const port = await freePort();
  let target: string | undefined;
  const wasm = wasmPart(`${NAME}:dev`, tell);
  const { optimizeDeps, server: watching } = wasm.settings();
  const server = await devServer<Given>({
    folder,
    port,
    exclude: [MODULE, ...optimizeDeps.exclude],
    ignored: [
      (one: string) => target !== undefined && isIn(one, target),
      ...watching.watch.ignored,
    ],
    plugin: {
      name: `${NAME}:dev`,
      // Only where neither okeru() nor webview() is in the settings of Vite
      async configResolved(config: Resolved & { root: string; configFile?: string }) {
        await wasm.prepare(folderOf(config), config);
      },
      configureServer: wasm.serve,
    },
  });
  const temporary = await mkdtemp(join(tmpdir(), 'okeru-dev-'));
  try {
    const { plugins } = server.config;
    const given = plugins.find(({ name }) => name === NAME)?.api ?? {};
    // What is being made has no newer version
    const own = folderOf(server.config);
    const { update: _, ...told } = await toldIn(own, { ...given, ...said });
    const { helper } = told;
    const made = helper === undefined ? undefined : await prepared(helper, own, true);
    if (made !== undefined) target = dirname(dirname(made.program));
    await server.listen();
    const page = join(temporary, 'page');
    await layFrom(port, page);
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
