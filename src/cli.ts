#!/usr/bin/env node
/** Finishes a built folder: `<command> dist --offline index.html`. */
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { version } from '../package.json';
import { finish } from './finish';
import { report } from './report';

const HELP = `okeru ${version}: makes a built web app installable and usable offline

  okeru <folder> [options]

  --offline <page>          the page shown without a network for an address that is not a file,
                            such as index.html for a single-page app
  --base <address>          the address the folder is served at (/)
  --worker <file>           the name of the service worker in the folder (sw.js)
  --also <address=folder>   another folder that is served too. Can be given more than once
  --visited <page>          a page of the server, such as '/articles/*', that opens again without a
                            network once it was seen. Can be given more than once
  --visited-signed-in <page>  the same for a page that is for one person only. Call forget() of
                            startPwa() when they sign out
  --help, --version`;

/** Throws for an option it does not know. */
const read = () =>
  parseArgs({
    allowPositionals: true,
    options: {
      base: { type: 'string' },
      offline: { type: 'string' },
      worker: { type: 'string' },
      also: { type: 'string', multiple: true },
      visited: { type: 'string', multiple: true },
      'visited-signed-in': { type: 'string', multiple: true },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
/** `_next/static=.next/static`: the address, and the folder that is served there. */
const pair = (text: string): [string, string] => {
  const [address = '', other] = text.split('=');
  if (other === undefined) throw new Error(`okeru: write --also as address=folder, not ${text}`);
  return [address, other];
};
/** These servers have the sizes of the files in them, and serve what is changed after the build cut off. */
async function refuseBuiltServer(at: string): Promise<void> {
  const servers = [
    { file: join(at, '../server/index.mjs'), use: 'the Nuxt module, okeru/nuxt' },
    { file: join(at, '../adapter-node.js'), use: 'okeru/sveltekit around the adapter' },
  ];
  const built = await Promise.all(
    servers.map(async ({ file, use }) => {
      try {
        await access(file);
        return use;
      } catch {
        return undefined;
      }
    }),
  );
  const use = built.find((name) => name !== undefined);
  if (use !== undefined) {
    throw new Error(`okeru: the server for ${at} is built already. Use ${use} instead`);
  }
}

async function run(): Promise<void> {
  const { values, positionals } = read();
  const {
    also,
    visited = [],
    'visited-signed-in': signedIn = [],
    help,
    version: asked,
    ...rest
  } = values;
  if (help === true || asked === true) {
    console.log(help === true ? HELP : version);
    return;
  }
  const [folder, ...more] = positionals;
  if (folder === undefined) throw new Error(`okeru: say which folder to finish\n\n${HELP}`);
  if (more.length > 0) {
    throw new Error(`okeru: one folder at a time, not ${positionals.join(' and ')}`);
  }
  await refuseBuiltServer(folder);
  report(
    await finish(folder, {
      ...rest,
      visited: [...visited, ...signedIn.map((path) => ({ path, signedIn: true }))],
      ...(also === undefined ? {} : { also: Object.fromEntries(also.map(pair)) }),
    }),
  );
}

try {
  await run();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
