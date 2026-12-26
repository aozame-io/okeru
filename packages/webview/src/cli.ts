#!/usr/bin/env node
/** The command line: `okeru-webview <folder> --id io.example.app`. */
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import { version as own } from '../package.json';
import { makeInstaller, pack } from './index';
import { CPUS, isCpu } from './thin';

const HELP = `okeru-webview ${own}: makes a built web app an app that opens in a window of its own

  npx @okeru/webview <folder> --id <id> [options]
  npx @okeru/webview installer <app> [--out <folder>] [--maker <name>]

  <folder>         the built web app, with index.html and manifest.webmanifest in it
  --id <id>        what the app is called among all apps, such as io.example.app. Keep it the same:
                   what the app stores is found by it
  --out <folder>   where the app is written (native)
  --app-version <version>
                   such as 1.2.3 (the version in package.json)
  --allow <what>   what the app uses; the page gets nothing else. One of camera, clipboard, location,
                   login, microphone, notifications, screen, shortcuts and tray, and it can be said
                   again for more. Macs ask with your words:
                   --allow "camera=To show you to the others"
  --mac <kind>     arm64 (Apple silicon) or x64 (Intel): on macOS, an app for only that kind of
                   Mac, which is smaller. Without it, the app runs on both
  --help, --version

  installer <app>  makes of the app in that folder (native) what others install it with: a .dmg on
                   macOS, a -setup.exe on Windows (NSIS has to be there) and a .deb on Linux.
                   Written to --out (release)
  --choices        whoever installs the app can choose: only for oneself or for everyone, and on
                   Windows the folder. On macOS this makes a .pkg
  --license <file> the terms of the app, a text to agree to
  --welcome <file> a text that is shown first (not in a .dmg or .deb)
  --picture <file> a PNG to show: 164x314 at the side on Windows, 640x400 behind a .dmg
  --maker <name>   who makes the app, such as "Example <hello@example.com>" (the name of the app)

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

/** Only those that were said. */
const given = (values: Readonly<Record<string, string | undefined>>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(values).flatMap(([name, value]) => (value === undefined ? [] : [[name, value]])),
  );

async function run(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      id: { type: 'string' },
      out: { type: 'string' },
      maker: { type: 'string' },
      license: { type: 'string' },
      welcome: { type: 'string' },
      picture: { type: 'string' },
      allow: { type: 'string', multiple: true, default: [] },
      mac: { type: 'string' },
      choices: { type: 'boolean', default: false },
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
  if (positionals[0] === 'installer' && positionals.length <= 2) {
    const [, app = 'native'] = positionals;
    const installer = await makeInstaller({
      app,
      outdir: values.out ?? 'release',
      choices: values.choices,
      ...given({
        maker: values.maker,
        license: values.license,
        welcome: values.welcome,
        picture: values.picture,
      }),
    });
    console.log(`${installer} is ready to hand out`);
    return;
  }
  const [page, ...rest] = positionals;
  if (page === undefined || rest.length > 0)
    throw new Error('name one folder: npx @okeru/webview dist --id io.example.app');
  if (values.id === undefined)
    throw new Error(
      '--id is missing: what the app is called among all apps, such as io.example.app',
    );
  const { mac } = values;
  if (mac !== undefined && !isCpu(mac))
    throw new Error(`--mac is ${CPUS.join(' or ')}, and not ${mac}`);
  const version = values['app-version'] ?? (await versionHere());
  const made = await pack({
    page,
    outdir: values.out ?? 'native',
    id: values.id,
    allow: Object.fromEntries(
      values.allow.map((one) => {
        const [name = '', ...reason] = one.split('=');
        return [name, reason.join('=')];
      }),
    ),
    ...(version === undefined ? {} : { version }),
    ...(mac === undefined ? {} : { mac }),
  });
  console.log(`${made} is ready to open`);
}

try {
  await run();
} catch (error) {
  console.error(`okeru-webview: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
