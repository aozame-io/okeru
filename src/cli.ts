#!/usr/bin/env node
/** Finishes a built folder: `<command> dist --offline index.html`. */
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { finish } from './finish';
import { report } from './report';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    base: { type: 'string' },
    icon: { type: 'string' },
    splash: { type: 'boolean' },
    offline: { type: 'string' },
    worker: { type: 'string' },
    also: { type: 'string', multiple: true },
  },
});
const [folder] = positionals;
const { also, ...rest } = values;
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

try {
  if (folder === undefined) throw new Error('okeru: say which folder to finish');
  await refuseBuiltServer(folder);
  report(
    await finish(folder, {
      ...rest,
      ...(also === undefined ? {} : { also: Object.fromEntries(also.map(pair)) }),
    }),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
