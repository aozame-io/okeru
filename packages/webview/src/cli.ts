#!/usr/bin/env node
/** The command line: `okeru-webview <folder> --id io.example.app`. */
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import { version as own } from '../package.json';
import { pack } from './index';

const HELP = `okeru-webview ${own}: makes a built web app an app that opens in a window of its own

  npx @okeru/webview <folder> --id <id> [options]

  <folder>         the built web app, with index.html and manifest.webmanifest in it
  --id <id>        what the app is called among all apps, such as io.example.app. Keep it the same:
                   what the app stores is found by it
  --out <folder>   where the app is written (native)
  --app-version <version>
                   such as 1.2.3 (the version in package.json)
  --help, --version

The app is for the system that this runs on: macOS, Windows or Linux.`;

async function versionHere(): Promise<string | undefined> {
  try {
    const here: unknown = JSON.parse(await readFile('package.json', 'utf8'));
    if (typeof here !== 'object' || here === null || !('version' in here)) return undefined;
    return typeof here.version === 'string' ? here.version : undefined;
  } catch {
    return undefined;
  }
}

async function run(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      id: { type: 'string' },
      out: { type: 'string', default: 'native' },
      'app-version': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  if (values.version === true) {
    console.log(own);
    return;
  }
  if (values.help === true) {
    console.log(HELP);
    return;
  }
  const [page, ...rest] = positionals;
  if (page === undefined || rest.length > 0)
    throw new Error('name one folder: npx @okeru/webview dist --id io.example.app');
  if (values.id === undefined)
    throw new Error(
      '--id is missing: what the app is called among all apps, such as io.example.app',
    );
  const version = values['app-version'] ?? (await versionHere());
  const made = await pack({
    page,
    outdir: values.out,
    id: values.id,
    ...(version === undefined ? {} : { version }),
  });
  console.log(`${made} is ready to open`);
}

try {
  await run();
} catch (error) {
  console.error(`okeru-webview: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
