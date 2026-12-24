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
  --icon <picture>          the square picture every icon is made of (icon.png, where there is one)
  --splash                  makes the screens iPhones and iPads show while the app opens
  --base <address>          the address the folder is served at (/)
  --worker <file>           the name of the service worker in the folder (sw.js)
  --also <address=folder>   another folder that is served too. Can be given more than once
  --help, --version`;

/** Throws for an option it does not know. */
const read = () =>
  parseArgs({
    allowPositionals: true,
    options: {
      base: { type: 'string' },
      icon: { type: 'string' },
      splash: { type: 'boolean' },
      offline: { type: 'string' },
      worker: { type: 'string' },
      also: { type: 'string', multiple: true },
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
  const { also, help, version: asked, ...rest } = values;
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
