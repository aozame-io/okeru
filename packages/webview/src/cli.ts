#!/usr/bin/env node
/** The command line: `okeru-webview <folder> --id io.example.app`, or only `okeru-webview` where okeru.config.ts says the rest. */
import { parseArgs } from 'node:util';

import { passedOver, said } from '../../pwa/src/configFile';
import { checked, read } from '../../pwa/src/model/read';
import { version as own } from '../package.json';
import { CPUS } from './about';
import { versionIn, webviewConfigIn } from './configFile';
import { develop } from './dev';
import { makeInstaller, pack } from './index';
import { AppId, Mac } from './model/names';
import { tell } from './model/options';
import { prepare } from './signing/prepare';
import { prepareKey } from './update/key';

const HELP = `okeru-webview ${own}: makes a built web app an app that opens in a window of its own

  npx @okeru/webview [folder] [--id <id>] [options]
  npx @okeru/webview dev [folder] [--id <id>] [--allow <what>]
  npx @okeru/webview installer [app] [--out <folder>] [--maker <name>] [--sign]
  npx @okeru/webview signing [file ...] [--github <owner/name>]
  npx @okeru/webview update-key [--id <id>]

  All of it can be in okeru.config.ts instead, in the folder this runs in. What is said here goes
  before it. https://aozame-io.github.io/okeru/webview/api/config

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
  --update <url>   the folder on a server where the app finds newer versions of itself, with https
  --public-key <key>
                   for --update: what update-key says
  --help, --version

  dev [folder]     while you make the app: runs the Vite of that folder (.) and shows its page in the
                   window of the app, where it changes as you write

  installer <app>  makes of the app in that folder (native) what others install it with: a .dmg on
                   macOS, a -setup.exe on Windows (NSIS has to be there) and a .deb on Linux.
                   Written to --out (release)
  --choices        whoever installs the app can choose: only for oneself or for everyone, and on
                   Windows the folder. On macOS this makes a .pkg
  --license <file> the terms of the app, a text to agree to
  --welcome <file> a text that is shown first (not in a .dmg or .deb)
  --picture <file> a PNG to show: 164x314 at the side on Windows, 640x400 behind a .dmg
  --maker <name>   who makes the app, such as "Example <hello@example.com>" (the name of the app)

  --sign           signs the app and the installer, and on macOS has Apple notarize them, so that they
                   open on other computers
  --no-sign        leaves out what okeru.config.ts says of it

  signing          says what is still missing for --sign, and does what can be done for you. Run it
                   again after each step. On macOS it takes the files that Apple gives you:
                     signing developerID_application.cer
                     signing AuthKey_ABCDE12345.p8 --issuer <id>
  --issuer <id>    the Issuer ID of App Store Connect, for the .p8
  --github <owner/name>
                   puts all that --sign takes into the secrets of that repository, with gh

  update-key       makes the key that newer versions are signed with, once for each app, and says
                   what to write into okeru.config.ts. The installer is signed with it then

The app is for the system that this runs on: macOS, Windows or Linux.`;

const NO_ID =
  '--id is missing, and there is no `id` in okeru.config.ts: what the app is called among all apps, such as io.example.app';

async function run(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    allowNegative: true,
    options: {
      id: { type: 'string' },
      out: { type: 'string' },
      maker: { type: 'string' },
      license: { type: 'string' },
      welcome: { type: 'string' },
      picture: { type: 'string' },
      allow: { type: 'string', multiple: true },
      mac: { type: 'string' },
      update: { type: 'string' },
      'public-key': { type: 'string' },
      choices: { type: 'boolean' },
      sign: { type: 'boolean' },
      github: { type: 'string' },
      issuer: { type: 'string' },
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
  const allow =
    values.allow === undefined
      ? {}
      : {
          allow: Object.fromEntries(
            values.allow.map((one) => {
              const [name = '', ...reason] = one.split('=');
              return [name, reason.join('=')];
            }),
          ),
        };
  if (positionals[0] === 'dev' && positionals.length <= 2) {
    const { id } = values;
    process.exitCode = await develop(positionals[1] ?? '.', { ...said({ id }), ...allow });
    return;
  }
  if (positionals[0] === 'signing') {
    console.log(await prepare(positionals.slice(1), said(values)));
    return;
  }
  if (positionals[0] === 'installer' && positionals.length <= 2) {
    const { outdir = 'native', installer: told = {} } = await webviewConfigIn('.');
    const { maker, license, welcome, picture, choices, sign } = values;
    const installer = await makeInstaller({
      ...told,
      ...said({ maker, license, welcome, picture, choices }),
      // Which certificate it is stays as the file says
      ...(sign === undefined
        ? {}
        : { sign: sign && (told.sign === undefined || told.sign === false ? true : told.sign) }),
      app: positionals[1] ?? outdir,
      outdir: values.out ?? told.outdir ?? 'release',
    });
    console.log(`${installer} is ready to hand out`);
    return;
  }
  if (positionals[0] === 'update-key' && positionals.length === 1) {
    const file = await webviewConfigIn('.');
    const id = values.id ?? file.id;
    if (id === undefined) throw new Error(NO_ID);
    const found = checked(AppId, id);
    if ('wrong' in found) throw new Error(found.wrong);
    console.log(await prepareKey(found.value));
    return;
  }
  const [folder, ...more] = positionals;
  const { installer: _installer, ...file } = await webviewConfigIn('.');
  const page = folder ?? file.page;
  if (page === undefined || more.length > 0)
    throw new Error(
      'name one folder: npx @okeru/webview dist --id io.example.app. Or say it as `page` in okeru.config.ts',
    );
  const other = folder === undefined ? undefined : await passedOver(folder);
  if (other !== undefined) tell(other);
  const id = values.id ?? file.id;
  if (id === undefined) throw new Error(NO_ID);
  const mac = read(Mac, values.mac);
  if (values.mac !== undefined && mac === undefined)
    throw new Error(`--mac is ${CPUS.join(' or ')}, and not ${values.mac}`);
  const { update: from, 'public-key': publicKey } = values;
  const version = values['app-version'] ?? file.version ?? (await versionIn('.'));
  const made = await pack({
    ...file,
    page,
    outdir: values.out ?? file.outdir ?? 'native',
    id,
    ...allow,
    ...(version === undefined ? {} : { version }),
    ...(mac === undefined ? {} : { mac }),
    ...(from === undefined && publicKey === undefined
      ? {}
      : { update: { from: '', publicKey: '', ...file.update, ...said({ from, publicKey }) } }),
  });
  console.log(`${made} is ready to open`);
}

try {
  await run();
} catch (error) {
  console.error(`okeru-webview: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
