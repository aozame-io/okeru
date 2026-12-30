#!/usr/bin/env node
/** The command line: `okeru-webview <folder> --id io.example.app`, or only `okeru-webview` where okeru.config.ts says the rest. */
import { resolve } from 'node:path';

import { detect } from '../../core/src/app/detect';
import { versionIn } from '../../core/src/app/project';
import { argumentsIn, lookFor } from '../../core/src/commandLine';
import { passedOver, said } from '../../core/src/configFile';
import { AppId } from '../../core/src/model/app';
import { checked } from '../../core/src/model/read';
import { wasmCommand } from '../../core/src/rust/wasm';
import { version as own } from '../package.json';
import { HELP, NO_ID, NO_STORE } from './cliTexts';
import { webviewConfigIn } from './configFile';
import { develop } from './dev';
import { helperCommand } from './helperTypes';
import { makeInstaller, pack } from './index';
import { tryInstaller } from './installer/index';
import { tell } from './model/options';
import { prepare } from './signing/prepare';
import { prepareKey } from './update/key';

const COMMANDS = ['dev', 'helper', 'installer', 'signing', 'update-key', 'wasm'];

async function run(): Promise<void> {
  const { values, positionals } = argumentsIn({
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
      connect: { type: 'string', multiple: true },
      site: { type: 'string', multiple: true },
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
      ...said({ id, command: values.command, connect: values.connect, sites: values.site, helper }),
      ...uses,
    });
    return;
  }
  if (positionals[0] === 'helper' && positionals.length <= 2) {
    console.log(await helperCommand(positionals[1] ?? values.helper));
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
  if (folder !== undefined) await lookFor(folder, COMMANDS);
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
    ...said({ connect: values.connect, sites: values.site }),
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
  const why = error instanceof Error ? error.message : String(error);
  console.error(`okeru-webview: ${why.replace(/^okeru: /u, '')}`);
  process.exitCode = 1;
}
