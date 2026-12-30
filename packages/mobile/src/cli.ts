#!/usr/bin/env node
/** The command line: `okeru-mobile <folder> --id io.example.app`, or only `okeru-mobile` where okeru.config.ts says the rest. */
import { detect } from '../../core/src/app/detect';
import { argumentsIn, lookFor } from '../../core/src/commandLine';
import { passedOver, said } from '../../core/src/configFile';
import { read } from '../../core/src/model/read';
import { version as own } from '../package.json';
import { type Device, DEVICES } from './about';
import { mobileConfigIn, toldIn } from './configFile';
import { develop } from './dev';
import { open, pack } from './index';
import { DeviceName } from './model/names';
import { tell } from './model/options';
import type { PackOptions } from './options';

const HELP = `okeru-mobile ${own}: makes a built web app an app for iPhone, iPad and Android

  bunx @okeru/mobile [folder] [--id <id>] [options]
  bunx @okeru/mobile dev <iphone|ipad|android> [--on <name>]
  bunx @okeru/mobile run <iphone|ipad|android> [--on <name>]

  All of it can be in \`mobile\` of okeru.config.ts or okeru.config.toml instead, in the folder
  this runs in. What is said here goes before it.

  <folder>         the built web app, with index.html in it. Left out, it is the one that the build of
                   Vite and others writes, such as dist
  --id <id>        what the app is called among all apps, such as io.example.app. It can never be
                   changed once the app is in a store
  --for <device>   iphone, ipad or android. It can be said again for more (all of them)
  --out <folder>   where the projects are written, ios/App.xcodeproj and android (mobile)
  --app-version <version>
                   such as 1.2.3 (the version in package.json)
  --build <number> the stores want a higher one for each upload (made of the version)
  --allow <what>   what the app uses; the page gets nothing else. One of camera, location and
                   microphone, and it can be said again for more. iPhones ask with your words:
                   --allow "camera=To show you to the others"
  --icon <file>    an SVG, or a square picture of 1024x1024 (the icon in the
                   manifest, or else public/icon.svg, icon.png and so on)
  --team <id>      the team at Apple that signs the app, such as A1B2C3D4E5
  --help, --version

  dev <device>     while you make the app: runs the Vite of this folder and shows its page in the app,
                   on what \`run\` opens. What you save is there at once. Ctrl+C ends it
  run <device>     builds the app that was made, and opens it: on a simulator (on a Mac with Xcode),
                   or on an Android phone or emulator (with Android Studio)
  --on <name>      which simulator, such as "iPhone 17", or your own iPhone or iPad by the name in its
                   settings. For Android, which phone, as adb devices calls it`;

const deviceOf = (name: string | undefined): Device => {
  const device = read(DeviceName, name);
  if (device === undefined)
    throw new Error(
      `name one of ${DEVICES.join(', ')}${name === undefined ? '' : `, and not ${name}`}`,
    );
  return device;
};

/** `camera=For a = b`, by what comes before the first `=`. */
const allowOf = (all: readonly string[]): Record<string, string> =>
  Object.fromEntries(
    all.map((one) => {
      const [name = '', ...reason] = one.split('=');
      return [name, reason.join('=')];
    }),
  );

async function run(): Promise<void> {
  const { values, positionals } = argumentsIn({
    allowPositionals: true,
    options: {
      id: { type: 'string' },
      for: { type: 'string', multiple: true },
      out: { type: 'string' },
      build: { type: 'string' },
      allow: { type: 'string', multiple: true },
      icon: { type: 'string' },
      team: { type: 'string' },
      on: { type: 'string' },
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
  const file = await mobileConfigIn('.');
  const outdir = values.out ?? file.outdir ?? 'mobile';
  const [folder, ...more] = positionals;
  const given: Partial<PackOptions> = said({
    id: values.id,
    icon: values.icon,
    team: values.team,
    version: values['app-version'],
    allow: values.allow === undefined ? undefined : allowOf(values.allow),
  });
  if (folder === 'dev' || folder === 'run') {
    if (more.length > 1) throw new Error(`name one device: bunx @okeru/mobile ${folder} iphone`);
    const device = deviceOf(more[0]);
    if (folder === 'dev') {
      await develop({ ...given, device, ...said({ on: values.on }) });
      return;
    }
    const on = await open({ app: outdir, device, ...said({ on: values.on }) });
    console.log(`the app is open on ${on}`);
    return;
  }
  if (folder !== undefined) await lookFor(folder, ['dev', 'run']);
  if (more.length > 0)
    throw new Error(
      'name one folder: bunx @okeru/mobile dist --id io.example.app. Or say it as `page` in okeru.config.ts or okeru.config.toml',
    );
  const built = folder ?? file.page;
  const { folder: page } = built === undefined ? await detect() : { folder: built };
  const other = folder === undefined ? undefined : await passedOver(folder);
  if (other !== undefined) tell(other);
  const { id, ...told } = await toldIn('.', given);
  const made = await pack({
    ...told,
    page,
    outdir,
    id,
    ...(values.build === undefined ? {} : { build: Number(values.build) }),
    ...(values.for === undefined ? {} : { devices: values.for.map((name) => deviceOf(name)) }),
  });
  if (made.ios !== undefined) console.log(`${made.ios} is ready to open in Xcode`);
  if (made.android !== undefined) console.log(`${made.android} is ready to open in Android Studio`);
}

try {
  await run();
} catch (error) {
  const why = error instanceof Error ? error.message : String(error);
  console.error(`okeru-mobile: ${why.replace(/^okeru: /u, '')}`);
  process.exitCode = 1;
}
