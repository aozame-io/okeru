/**
 * `okeru-mobile dev`: runs the Vite of whoever makes the app, and shows its page in the app on a simulator, an emulator or a phone. The app
 * asks the server for all that it would find in itself, so the page has its real address and all that the app adds. It is an app of its
 * own, made among what is temporary: nothing of it is in the one that goes to a store.
 */
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { devServer, folderOf, freePort, layFrom } from '../../core/src/app/devServer';
import { said } from '../../core/src/configFile';
import type { Device } from './about';
import { type AppleTarget, appleTarget } from './apple';
import { toldIn } from './configFile';
import { OWN } from './files';
import { type Gate, openGate, ownAddress } from './gate';
import { pack, type Projects } from './index';
import { tell } from './model/options';
import { openWith } from './open';
import type { PackOptions } from './options';

const PLACE = 'http://127.0.0.1:0';

async function change(path: string, from: string, to: string): Promise<void> {
  const text = await readFile(path, 'utf8');
  if (!text.includes(from)) throw new Error(`there is no ${from} in ${path}`);
  await writeFile(
    path,
    text.replace(from, () => to),
  );
}

/** Only here does an app come to know of a server: its own files (`PageFiles`) are taken out, and those of the server put in. */
async function pointTo({ ios, android }: Projects, place: string, id: string): Promise<void> {
  const lay = async (name: string, path: string): Promise<void> => {
    await writeFile(path, await readFile(join(OWN, 'native/dev', name)));
    await change(path, PLACE, place);
  };
  if (ios !== undefined) {
    const inside = join(ios, '../App');
    await lay('PageFiles.swift', join(inside, 'PageFiles.swift'));
    const start = '<plist version="1.0"><dict>';
    await change(
      join(inside, 'Info.plist'),
      start,
      `${start}<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
<key>NSLocalNetworkUsageDescription</key><string>It shows the page from your computer while you make it.</string>`,
    );
  }
  if (android !== undefined) {
    const main = join(android, 'app/src/main');
    await lay('PageFiles.java', join(main, 'java/io/okeru/app/PageFiles.java'));
    await change(
      join(main, 'AndroidManifest.xml'),
      '<application',
      '<application\n        android:usesCleartextTraffic="true"',
    );
    // The page names the finished app as the place to come back to after signing in
    const scheme = id.toLowerCase();
    await change(
      join(main, 'AndroidManifest.xml'),
      `android:scheme="${scheme}.dev"`,
      `android:scheme="${scheme}"`,
    );
  }
}

type DevOptions = Partial<PackOptions> & { device: Device; on?: string };
/** Ends when the person ends it. */
export async function develop({ device, on, ...given }: DevOptions): Promise<void> {
  const ended = Promise.withResolvers<'ended'>();
  const end = (): void => {
    ended.resolve('ended');
  };
  // From the start: what is temporary goes away also when the person ends it while the app is built
  process.once('SIGINT', end).once('SIGTERM', end);
  const folder = await realpath('.');
  const target = device === 'android' ? undefined : await appleTarget(device, on);
  const port = await freePort();
  const gate = target?.isPhone === true ? await openGate(ownAddress(), port) : undefined;
  try {
    await show({ device, on, given, folder, port, target, gate, ended: ended.promise });
  } finally {
    gate?.close();
  }
}

type Showing = {
  device: Device;
  on: string | undefined;
  given: Partial<PackOptions>;
  folder: string;
  port: number;
  target: AppleTarget | undefined;
  gate: Gate | undefined;
  ended: Promise<'ended'>;
};
async function show(showing: Showing): Promise<void> {
  const { device, on, given, folder, port, target, gate, ended } = showing;
  const server = await devServer({
    folder,
    port,
    plugin: { name: 'okeru-mobile:dev' },
    ...(gate === undefined
      ? {}
      : { hears: { host: gate.host, port: gate.port, path: `${gate.secret}/` } }),
  });
  const temporary = await mkdtemp(join(tmpdir(), 'okeru-mobile-dev-'));
  try {
    const told = await toldIn(folderOf(server.config), given);
    await server.listen();
    const page = join(temporary, 'page');
    await layFrom(port, page);
    // Its title is the name of an app that has no manifest
    const first = await fetch(`http://127.0.0.1:${String(port)}/`, {
      headers: { accept: 'text/html' },
    });
    if (first.ok) await writeFile(join(page, 'index.html'), await first.text());
    const app = join(temporary, 'app');
    // What it stores while it is being made is not that of the real app, and both can be on one phone
    const made = await pack({
      ...told,
      id: `${told.id}.dev`,
      devices: [device],
      page,
      outdir: app,
    });
    const place =
      gate === undefined
        ? `http://127.0.0.1:${String(port)}`
        : `http://${gate.host}:${String(gate.port)}/${gate.secret}`;
    await pointTo(made, place, told.id);
    tell('building the app, which takes a while');
    const opening = openWith({ app, device, ...said({ on }) }, { port, ...said({ target }) });
    const opened = await Promise.race([opening, ended]);
    if (opened === 'ended') {
      // The tools end with the same key
      await opening.catch(() => undefined);
      return;
    }
    server.printUrls();
    tell(`the page is in the app on ${opened.name}. Press Ctrl+C to end`);
    if (gate !== undefined)
      tell(
        `${opened.name} has to be in the same Wi-Fi as this Mac. Allow the local network there when it asks`,
      );
    await ended;
    await opened.end();
  } finally {
    await server.close();
    await rm(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  }
}
