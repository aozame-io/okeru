#!/usr/bin/env node
/** Finishes a built folder: `<command> dist --offline index.html`. */
import { parseArgs } from 'node:util';

import { finish } from './finish';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    base: { type: 'string' },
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
try {
  if (folder === undefined) throw new Error('okeru: say which folder to finish');
  const { files, bytes, warnings } = await finish(folder, {
    ...rest,
    ...(also === undefined ? {} : { also: Object.fromEntries(also.map(pair)) }),
  });
  for (const line of warnings) console.warn(`okeru: ${line}`);
  console.warn(
    `okeru: ${String(files)} files (${(bytes / 1024).toFixed(0)} KB) are kept for use without a network`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
