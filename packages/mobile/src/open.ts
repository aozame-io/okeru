/** Builds a project and opens the app: on an iPhone, an iPad or a simulator of them, or on an Android phone or emulator. */
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

import { exists } from '../../core/src/folder';
import type { Device } from './about';
import { androidIdOf } from './android';
import { type AppleTarget, appleTarget, openOnApple } from './apple';
import { madeIn } from './model/made';
import { run } from './tool';

/** What it was opened on, and what is to be done once it needs the computer no more. */
type Opened = { name: string; end: () => Promise<void> };

/** The first that is there. */
async function firstOf(paths: readonly (string | undefined)[]): Promise<string | undefined> {
  const real = paths.flatMap((path) => (path === undefined || path === '' ? [] : [path]));
  const there = await Promise.all(real.map((path) => exists(path)));
  return real.find((_, at) => there[at] === true);
}

/** Where Android Studio puts it, unless the person said another place. */
async function androidHome(): Promise<string> {
  const { ANDROID_HOME, ANDROID_SDK_ROOT, LOCALAPPDATA } = process.env;
  const found = await firstOf([
    ANDROID_HOME,
    ANDROID_SDK_ROOT,
    join(homedir(), 'Library/Android/sdk'),
    join(homedir(), 'Android/Sdk'),
    LOCALAPPDATA === undefined ? undefined : join(LOCALAPPDATA, 'Android/Sdk'),
  ]);
  if (found === undefined)
    throw new Error(
      'the SDK of Android is needed, and was not found. Install Android Studio and open it once, or say in ANDROID_HOME where it is',
    );
  return found;
}

/** Android Studio brings a Java along. One that the person has chosen goes before it. */
async function javaHome(): Promise<Readonly<Record<string, string>>> {
  if ((process.env['JAVA_HOME'] ?? '') !== '') return {};
  const found = await firstOf([
    '/Applications/Android Studio.app/Contents/jbr/Contents/Home',
    String.raw`C:\Program Files\Android\Android Studio\jbr`,
    '/opt/android-studio/jbr',
  ]);
  return found === undefined ? {} : { JAVA_HOME: found };
}

/** What `adb devices` lists as ready: neither one that is starting, nor one that has not let this computer in. */
export const readyIn = (listed: string): string[] =>
  Array.from(listed.matchAll(/^(\S+)\tdevice\b/gmu), ([, name = '']) => name);

async function openOnAndroid(
  folder: string,
  id: string,
  name: string | undefined,
  port: number | undefined,
): Promise<Opened> {
  const isWindows = process.platform === 'win32';
  const home = await androidHome();
  const adb = join(home, 'platform-tools', isWindows ? 'adb.exe' : 'adb');
  const ready = readyIn(await run([adb, 'devices']));
  const phone = name === undefined ? ready[0] : ready.find((one) => one === name);
  if (phone === undefined)
    throw new Error(
      name === undefined
        ? 'there is no Android phone or emulator. Start an emulator in Android Studio, or connect a phone with USB debugging'
        : `there is no ${name}. There is: ${ready.join(', ') || 'nothing'}`,
    );
  await run([isWindows ? 'gradlew.bat' : './gradlew', '--quiet', ':app:assembleDebug'], {
    cwd: folder,
    env: { ANDROID_HOME: home, ...(await javaHome()) },
    quiet: false,
  });
  const app = join(folder, 'app/build/outputs/apk/debug/app-debug.apk');
  await run([adb, '-s', phone, 'install', '-r', app]);
  const place = `tcp:${String(port)}`;
  if (port !== undefined) await run([adb, '-s', phone, 'reverse', place, place]);
  const start = `${id}/io.okeru.app.MainActivity`;
  await run([adb, '-s', phone, 'shell', 'am', 'start', '-S', '-W', '-n', start]);
  return {
    name: phone,
    end: async () => {
      // The phone may be gone by then, and this with it
      if (port !== undefined)
        await run([adb, '-s', phone, 'reverse', '--remove', place]).catch(() => '');
    },
  };
}

export type OpenOptions = {
  /** The folder that `pack` wrote. */
  app: string;
  device: Device;
  /**
   * A simulator by its name, such as `iPhone 17`, an iPhone or iPad by the name it has in its settings, or an Android phone as `adb devices`
   * calls it. Left out, a simulator or an Android phone that is there.
   */
  on?: string;
};

/** What `dev` knows more: the port of this computer that the app is to reach as its own, or what of Apple was chosen already. */
type Known = { port?: number; target?: AppleTarget };

export async function openWith(
  { app, device, on }: OpenOptions,
  { port, target }: Known = {},
): Promise<Opened> {
  const { id, devices } = await madeIn(app);
  if (!devices.includes(device))
    throw new Error(
      `the app in ${app} was not made for ${device}, but for ${devices.join(' and ')}`,
    );
  if (device === 'android')
    return openOnAndroid(resolve(app, 'android'), androidIdOf(id), on, port);
  const chosen = target ?? (await appleTarget(device, on));
  await openOnApple(resolve(app, 'ios'), id, chosen);
  return { name: chosen.name, end: () => Promise.resolve() };
}

/** Gives the name of what it was opened on. */
export async function open(options: OpenOptions): Promise<string> {
  const { name } = await openWith(options);
  return name;
}
