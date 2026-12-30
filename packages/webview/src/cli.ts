#!/usr/bin/env node
/** The command line: `okeru-webview <folder> --id io.example.app`, or only `okeru-webview` where okeru.config.ts says the rest. */
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { passedOver, said } from '../../pwa/src/configFile';
import { detect } from '../../pwa/src/detect';
import { checked } from '../../pwa/src/model/read';
import { wasmCommand } from '../../pwa/src/wasm';
import { version as own } from '../package.json';
import { versionIn, webviewConfigIn } from './configFile';
import { develop } from './dev';
import { MODULE, prepared } from './helperTypes';
import { makeInstaller, pack } from './index';
import { tryInstaller } from './installer/index';
import { AppId } from './model/names';
import { tell } from './model/options';
import { prepare } from './signing/prepare';
import { prepareKey } from './update/key';

const HELP = `okeru-webview ${own}: makes a built web app an app that opens in a window of its own

  bunx @okeru/webview [folder] [--id <id>] [options]
  bunx @okeru/webview dev [folder] [--id <id>] [--allow <what>] [--fetch <address>]
                               [--service <type>]
  bunx @okeru/webview helper [folder]
  bunx @okeru/webview wasm
  bunx @okeru/webview installer [app] [--out <folder>] [--maker <name>] [--sign]
  bunx @okeru/webview installer [app] --store [--try]
  bunx @okeru/webview signing [file ...] [--github <owner/name>]
  bunx @okeru/webview update-key [--id <id>]

  All of it can be in okeru.config.ts or okeru.config.toml instead, in the folder this runs in.
  What is said here goes before it. https://aozame-io.github.io/okeru/webview/api/config

  <folder>         the built web app, with index.html in it. Left out, it is the one that the build of
                   Vite and others writes, such as dist
  --id <id>        what the app is called among all apps, such as io.example.app. Keep it the same:
                   what the app stores is found by it
  --icon <file>    an SVG, or a square picture of 512x512 or more (the icon in the manifest, or else
                   public/icon.svg, icon.png and so on)
  --out <folder>   where the app is written (native)
  --app-version <version>
                   such as 1.2.3 (the version in package.json)
  --allow <what>   what the app uses; the page gets nothing else. One of any-command, apps,
                   awake, badge, bluetooth, camera, clipboard, device, files, identity, idle, load,
                   location, login, microphone, network, notifications, paste, power, screen,
                   secrets, shortcuts, threads, top, transparent, tray and usb, and it can be said
                   again for more. Macs ask with your words:
                   --allow "camera=To show you to the others"
  --read <folder>  for --allow files: a folder that the page may read without the person choosing it,
                   such as documents or documents/Notes, or all. It can be said again for more
  --write <folder>
                   the same, to read and to write
  --fetch <address>
                   where appFetch() of the page may fetch from, such as https://api.example.com,
                   https://*.example.com, https://* for all of the web, or local for this computer
                   and the network around it. It can be said again for more
  --may-run <line> a command that the page may run, such as "ffprobe <file>", where any-command would
                   be too much. <file> stands for a file that the person has chosen, and * for one
                   argument that the page chooses. It can be said again
  --service <type> with --allow network: what the app looks for on the network, such as _ipp._tcp
                   for printers. It can be said again for more
  --command <name> what opens the app in a terminal, such as notes for: notes ./folder
                   The page puts it there with setCommand() when the person wants it
  --helper <path>  a program of your own that comes with the app, and the only one that the page can
                   run: the folder of a crate in Rust, which is built with the app, or a file that
                   is built already, in any language
  --click-through  on macOS, a click into a window behind another one is for the page, too. Else it only
                   brings the window to the front
  --error-log      writes down on the computer of the person what goes wrong in the app, in a file that the
                   page can show them with showErrorLog(). It is sent nowhere by itself
  --update <url>   the folder on a server where the app finds newer versions of itself, with https
  --public-key <key>
                   for --update: what update-key says
  --help, --version

  dev [folder]     while you make the app: runs the Vite of that folder (.) and shows its page in the
                   window of the app, where it changes as you write

  helper [folder]  builds the helper in Rust in that folder (\`helper\` in okeru.config.ts) and writes
                   its types, for an editor or a check of the types. The Vite plugin and \`dev\` do it
                   by themselves

  wasm             builds the crates for the page (\`wasm\` in okeru.config.ts), and writes the modules
                   that it imports. The Vite plugin and \`dev\` do it by themselves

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

  --store          makes a package for the Microsoft Store instead (.msix), which signs it for you. What the
                   Store calls the app is in okeru.config.ts, as installer.store. Only on Windows
  --try            with --store: has this computer open the app as if it came from the Store

  signing          says what is still missing for --sign, and does what can be done for you. Run it
                   again after each step. On macOS it takes the files that Apple gives you:
                     signing developerID_application.cer
                     signing AuthKey_ABCDE12345.p8 --issuer <id>
  --issuer <id>    the Issuer ID of App Store Connect, for the .p8
  --github <owner/name>
                   puts all that --sign takes into the secrets of that repository, with gh

  update-key       makes the key that newer versions are signed with, once for each app, and says
                   what to write into okeru.config.ts. The installer is signed with it then

The app is for the system that this runs on: macOS (Apple silicon), Windows or Linux.`;

const NO_ID =
  '--id is missing, and there is no `id` in okeru.config.ts or okeru.config.toml: what the app is called among all apps, such as io.example.app';

const NO_STORE = `okeru.config.ts does not say what the Store calls the app. Reserve its name in Partner Center, and copy what is there under "Product identity":

  installer: {
    store: {
      name: '…',          // Package/Identity/Name
      publisher: 'CN=…',  // Package/Identity/Publisher
      publisherName: '…', // Package/Properties/PublisherDisplayName
    },
  },`;

async function run(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    allowNegative: true,
    options: {
      id: { type: 'string' },
      icon: { type: 'string' },
      out: { type: 'string' },
      maker: { type: 'string' },
      license: { type: 'string' },
      welcome: { type: 'string' },
      picture: { type: 'string' },
      allow: { type: 'string', multiple: true },
      'may-run': { type: 'string', multiple: true },
      read: { type: 'string', multiple: true },
      write: { type: 'string', multiple: true },
      fetch: { type: 'string', multiple: true },
      // Until 0.1.0. pack() says what to do instead
      service: { type: 'string', multiple: true },
      command: { type: 'string' },
      mac: { type: 'string' },
      helper: { type: 'string' },
      'click-through': { type: 'boolean' },
      'error-log': { type: 'boolean' },
      update: { type: 'string' },
      'public-key': { type: 'string' },
      choices: { type: 'boolean' },
      sign: { type: 'boolean' },
      store: { type: 'boolean' },
      try: { type: 'boolean' },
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
  const mayRun = values['may-run']?.map((line) => line.trim().split(/\s+/u));
  const { read: reads, write: writes } = values;
  const uses = {
    ...said({
      services: values.service,
      mayRun,
      clickThrough: values['click-through'],
      errorLog: values['error-log'],
    }),
    ...(values.allow === undefined
      ? {}
      : {
          allow: Object.fromEntries(
            values.allow.map((one) => {
              const [name = '', ...reason] = one.split('=');
              return [name, reason.join('=')];
            }),
          ),
        }),
    // Either of them says all of it, so that nothing of okeru.config.ts is left open unseen
    ...(reads === undefined && writes === undefined
      ? {}
      : { files: { read: reads ?? [], write: writes ?? [] } }),
  };
  if (positionals[0] === 'dev' && positionals.length <= 2) {
    const { id } = values;
    const helper = values.helper === undefined ? undefined : resolve(values.helper);
    process.exitCode = await develop(positionals[1] ?? '.', {
      ...said({ id, command: values.command, fetch: values.fetch, helper }),
      ...uses,
    });
    return;
  }
  if (positionals[0] === 'helper' && positionals.length <= 2) {
    const { helper } = await webviewConfigIn('.');
    const path = positionals[1] ?? values.helper ?? helper;
    if (path === undefined)
      throw new Error('say which folder the helper is in, or as `helper` in okeru.config.ts');
    if ((await prepared(resolve(path), resolve('.'), false)) === undefined)
      throw new Error(`there is no crate in ${path}: a Cargo.toml is missing`);
    console.log(`${MODULE} is ready to import`);
    return;
  }
  if (positionals[0] === 'wasm' && positionals.length === 1) {
    console.log(await wasmCommand(tell));
    return;
  }
  if (positionals[0] === 'signing') {
    console.log(await prepare(positionals.slice(1), said(values)));
    return;
  }
  if (positionals[0] === 'installer' && positionals.length <= 2) {
    const { outdir = 'native', installer: { store, ...told } = {} } = await webviewConfigIn('.');
    const { maker, license, welcome, picture, choices, sign } = values;
    if (values.try === true && values.store !== true) throw new Error('--try goes with --store');
    if (values.store === true && store === undefined) throw new Error(NO_STORE);
    const options = {
      ...told,
      ...(values.store === true ? { store } : {}),
      ...said({ maker, license, welcome, picture, choices }),
      // Which certificate it is stays as the file says
      ...(sign === undefined
        ? {}
        : { sign: sign && (told.sign === undefined || told.sign === false ? true : told.sign) }),
      app: positionals[1] ?? outdir,
      outdir: values.out ?? told.outdir ?? 'release',
    };
    if (values.try === true) {
      const folder = await tryInstaller(options);
      console.log(
        `The app is in the start menu now, as if it came from the Store. It runs from ${folder}. Remove it there when you are done`,
      );
      return;
    }
    const installer = await makeInstaller(options);
    console.log(
      `${installer} is ready to ${values.store === true ? 'upload to Partner Center' : 'hand out'}`,
    );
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
  if (more.length > 0)
    throw new Error(
      'name one folder: bunx @okeru/webview dist --id io.example.app. Or say it as `page` in okeru.config.ts or okeru.config.toml',
    );
  const built = folder ?? file.page;
  const { folder: page } = built === undefined ? await detect() : { folder: built };
  const other = folder === undefined ? undefined : await passedOver(folder);
  if (other !== undefined) tell(other);
  const id = values.id ?? file.id;
  if (id === undefined) throw new Error(NO_ID);
  const { update: from, 'public-key': publicKey } = values;
  const version = values['app-version'] ?? file.version ?? (await versionIn('.'));
  const made = await pack({
    ...file,
    page,
    outdir: values.out ?? file.outdir ?? 'native',
    id,
    ...uses,
    ...said({ command: values.command }),
    ...said({ icon: values.icon }),
    ...said({ helper: values.helper }),
    ...said({ fetch: values.fetch }),
    ...(version === undefined ? {} : { version }),
    ...(from === undefined && publicKey === undefined
      ? {}
      : { update: { from: '', publicKey: '', ...file.update, ...said({ from, publicKey }) } }),
    ...said({ mac: values.mac }),
  });
  console.log(`${made} is ready to open`);
}

try {
  await run();
} catch (error) {
  console.error(`okeru-webview: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
