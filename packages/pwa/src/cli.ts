#!/usr/bin/env node
/** The command line: `<command>` after the build finishes what it wrote. */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { detect, type Found } from '../../core/src/app/detect';
import { argumentsIn, lookFor } from '../../core/src/commandLine';
import { passedOver, said } from '../../core/src/configFile';
import { exists } from '../../core/src/folder';
import { read as readAs } from '../../core/src/model/read';
import { didYouMean } from '../../core/src/near';
import { wasmCommand } from '../../core/src/rust/wasm';
import { version } from '../package.json';
import { cleanupSource } from './build/cleanup';
import { pwaConfigIn } from './build/configFile';
import { How } from './build/model/options';
import { report } from './build/report';
import { sendDev, writeKey } from './dev/push';
import { devWorker } from './dev/source';
import { diagnose, textOf } from './doctor/doctor';
import { finish } from './finish';

const HELP = `okeru ${version}: makes a built web app installable and usable offline

  okeru [folder] [options]  finishes a build. Left out, the folder is found
  okeru clean               for development: removes what a build left behind in the browser
  okeru clean <folder>      writes a worker that removes okeru from the browsers of people
  okeru doctor [folder or address]  looks for mistakes, and says what to do about them. Changes nothing. Left
                            out, it looks at the project here. With the address of a published app, such as
                            https://example.com, at what the host makes of it. Takes --also and --worker
  okeru wasm                builds the crates in Rust for the page (\`wasm\` in okeru.config.ts), and writes the
                            modules that it imports. For builds without Vite, whose plugin does it by itself
  okeru push-key            makes the key a server needs to send notifications, and writes it beside the app
  okeru push <title>        sends a notification to the browsers that asked for them in the development server
                            of Vite

  What is said again and again can be in okeru.config.ts or okeru.config.toml, in the folder this
  runs in. What is said here goes before it. https://aozame-io.github.io/okeru/pwa/api/config

  --offline <page>          the page shown without a network for an address that is not a file.
                            Left out: offline.html, 200.html, the one React Router or TanStack Start writes,
                            or index.html where it is the only page.
                            '/settings/*=settings.html' is for some addresses only. Can be given more than once
  --pages <address=page>    the page that is shown at addresses that are not files, without asking the
                            server, such as '/boards/*=index.html'. Can be given more than once
  --ignore <address>        what the service worker leaves alone, such as '/api/*'. Can be given more than once
  --needs <files>           files the app does not work without, such as '/*.wasm'. They are kept from the
                            first visit on, also those of more than 5 MB. Can be given more than once
  --icon <picture>          the picture every icon is made of: an SVG, or a square one of 512x512 or
                            more (public/icon.svg, icon.png and so on, or the same in static)
  --splash                  makes the screens iPhones and iPads show while the app opens
  --base <address>          the address the folder is served at (/)
  --worker <file>           the name of the service worker in the folder (sw.js)
  --also <address=folder>   another folder that is served too. Can be given more than once
  --visited <page>          a page of the server, such as '/articles/*', that opens again without a
                            network once it was seen. Can be given more than once
  --visited-signed-in <page>  the same for a page that is for one person only. Call forget() of
                            startPwa() when they sign out
  --keep <address=how>      answers to keep that are not files, such as '/api/*=network-first'.
                            Or cache-first, or stale-while-revalidate. Can be given more than once
  --resend <address>        where to what is sent waits for a network. Can be given more than once
  --add-to-worker <file>    a script that is put into the service worker
  --open <page>             for push: the page a press on the notification opens
  --help, --version`;

/** Throws for an option it does not know. */
const read = () =>
  argumentsIn({
    allowPositionals: true,
    options: {
      base: { type: 'string' },
      icon: { type: 'string' },
      splash: { type: 'boolean' },
      offline: { type: 'string', multiple: true },
      pages: { type: 'string', multiple: true },
      ignore: { type: 'string', multiple: true },
      needs: { type: 'string', multiple: true },
      worker: { type: 'string' },
      open: { type: 'string' },
      also: { type: 'string', multiple: true },
      visited: { type: 'string', multiple: true },
      'visited-signed-in': { type: 'string', multiple: true },
      keep: { type: 'string', multiple: true },
      resend: { type: 'string', multiple: true },
      'add-to-worker': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
/** `_next/static=.next/static` or `/api/*=network-first`: an address, and what is said about it. */
const pair = (text: string): [string, string] => {
  const [address = '', other] = text.split('=');
  if (other === undefined) throw new Error(`okeru: ${text} needs an = between its two parts`);
  return [address, other];
};
const keepOf = (text: string): [string, How] => {
  const [address, word] = pair(text);
  const how = readAs(How, word);
  if (how === undefined) {
    throw new Error(
      `okeru: ${address} is kept '${word}', which is none of ${How.options.join(', ')}${didYouMean(word, How.options)}`,
    );
  }
  return [address, how];
};
/** `page.html` is for every address, and `/settings/*=settings.html` for some. */
function offlineOf(all: readonly string[]): Record<string, string> {
  const names = all.filter((text) => !text.startsWith('/'));
  if (names.length > 1) {
    throw new Error(`okeru: one page for offline use, not ${names.join(' and ')}`);
  }
  const some = all.filter((text) => text.startsWith('/')).map(pair);
  return Object.fromEntries([...some, ...names.map((name): [string, string] => ['/*', name])]);
}
/** These servers have the sizes of the files in them, and serve what is changed after the build cut off. */
async function refuseBuiltServer(at: string): Promise<void> {
  const servers = [
    {
      file: join(at, '../server/index.mjs'),
      use: 'the Nuxt module, @okeru/pwa/nuxt (or with Nitro in Vite, okeru() of @okeru/pwa/vite)',
    },
    { file: join(at, '../adapter-node.js'), use: '@okeru/pwa/sveltekit around the adapter' },
  ];
  const built = await Promise.all(
    servers.map(async ({ file, use }) => ((await exists(file)) ? use : undefined)),
  );
  const use = built.find((name) => name !== undefined);
  if (use !== undefined) {
    throw new Error(`okeru: the server for ${at} is built already. Use ${use} instead`);
  }
}

/**
 * For a folder that is named, okeru is to go from the browsers of people. Without one it is for development, where the
 * worker stays for notifications. The folder of files that are served as they are is called static in SvelteKit.
 */
async function cleanIn(folder: string | undefined, worker = 'sw.js'): Promise<void> {
  const into = folder ?? ((await exists('static')) ? 'static' : 'public');
  if (!(await exists(into))) throw new Error(`okeru: there is no folder ${into}`);
  await writeFile(join(into, worker), folder === undefined ? await devWorker(into) : cleanupSource);
}

/** Prints what is wrong. A mistake makes the command fail, so that CI can run it. */
async function doctor(
  targets: readonly string[],
  { also, worker, ...others }: ReturnType<typeof read>['values'],
): Promise<void> {
  const [other] = Object.keys(others);
  if (other !== undefined) {
    throw new Error(`okeru: doctor takes only --also and --worker, not --${other}`);
  }
  if (targets.length > 1) {
    throw new Error(`okeru: one folder or address at a time, not ${targets.join(' and ')}`);
  }
  const diagnosis = await diagnose(targets[0], {
    ...(also === undefined ? {} : { also: Object.fromEntries(also.map(pair)) }),
    ...(worker === undefined ? {} : { worker }),
  });
  console.log(textOf(diagnosis));
  if (diagnosis.findings.some(({ kind }) => kind === 'mistake')) process.exitCode = 1;
}

/** What is about notifications, which has nothing to do with a build. */
async function push(
  [name, ...words]: readonly string[],
  { open, ...others }: ReturnType<typeof read>['values'],
): Promise<void> {
  const [other] = Object.keys(others);
  if (other !== undefined) throw new Error(`okeru: ${String(name)} does not take --${other}`);
  if (name === 'push') {
    console.log(await sendDev('.', words.join(' '), open));
    return;
  }
  if (open !== undefined || words.length > 0) throw new Error('okeru: push-key takes nothing else');
  console.log(await writeKey('.'));
}

async function run(): Promise<void> {
  const { values, positionals } = read();
  const {
    also,
    visited,
    'visited-signed-in': signedIn,
    keep,
    offline,
    pages,
    'add-to-worker': addToWorker,
    help,
    version: asked,
    open,
    ...rest
  } = values;
  if (help === true || asked === true) {
    console.log(help === true ? HELP : version);
    return;
  }
  if (positionals[0] === 'doctor') {
    await doctor(positionals.slice(1), values);
    return;
  }
  if (positionals[0] === 'wasm' && positionals.length === 1) {
    console.log(await wasmCommand(console.warn));
    return;
  }
  if (positionals[0] === 'push' || positionals[0] === 'push-key') {
    await push(positionals, values);
    return;
  }
  if (open !== undefined) throw new Error('okeru: only `okeru push` takes --open');
  const clean = positionals[0] === 'clean';
  const [folder, ...more] = clean ? positionals.slice(1) : positionals;
  if (more.length > 0) {
    throw new Error(`okeru: one folder at a time, not ${[folder, ...more].join(' and ')}`);
  }
  if (clean) {
    const told = rest.worker === undefined ? await pwaConfigIn('.') : undefined;
    await cleanIn(folder, rest.worker ?? told?.value.worker);
    return;
  }
  const { folder: built, ...found }: Found = folder === undefined ? await detect() : { folder };
  if (folder !== undefined) await lookFor(folder, ['clean', 'doctor', 'wasm', 'push-key', 'push']);
  await refuseBuiltServer(built);
  if (folder === undefined) console.warn(`okeru: finishing ${built}`);
  const other = folder === undefined ? undefined : await passedOver(folder);
  if (other !== undefined) console.warn(`okeru: ${other}`);
  const file = await pwaConfigIn('.');
  const served = also === undefined ? file?.value.also : Object.fromEntries(also.map(pair));
  report(
    await finish(built, {
      ...found,
      ...file?.value,
      ...said(rest),
      ...(visited === undefined && signedIn === undefined
        ? {}
        : {
            visited: [
              ...(visited ?? []),
              ...(signedIn ?? []).map((path) => ({ path, signedIn: true })),
            ],
          }),
      // What Next.js serves is served all the same
      ...(served === undefined ? {} : { also: { ...found.also, ...served } }),
      ...(offline === undefined ? {} : { offline: offlineOf(offline) }),
      ...(pages === undefined ? {} : { pages: Object.fromEntries(pages.map(pair)) }),
      ...(keep === undefined ? {} : { keep: Object.fromEntries(keep.map(keepOf)) }),
      ...(addToWorker === undefined ? {} : { addToWorker }),
    }),
  );
}

try {
  await run();
} catch (error) {
  const why = error instanceof Error ? error.message : String(error);
  console.error(why.startsWith('okeru: ') ? why : `okeru: ${why}`);
  process.exitCode = 1;
}
