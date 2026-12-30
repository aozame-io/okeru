/** Builds a project and opens the app: on a simulator of an iPhone or iPad, or on an Android phone or emulator. */
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

import { exists } from '../../core/src/folder';
import { readJson } from '../../core/src/model/read';
import { usualEnv } from '../../core/src/rust/cargo';
import type { Device } from './about';
import { androidIdOf } from './android';
import { madeIn } from './model/made';
import { type Simulator, Simulators } from './model/tools';

type How = { cwd?: string; env?: Readonly<Record<string, string>>; quiet?: boolean };
/** Runs a tool, and gives what it said when it is `quiet`. Otherwise the person sees it. */
async function run(
  [tool, ...rest]: readonly [string, ...string[]],
  { cwd, env = {}, quiet = true }: How = {},
): Promise<string> {
  const parts: Buffer[] = [];
  const child = spawn(tool, rest, {
    ...(cwd === undefined ? {} : { cwd }),
    env: { ...usualEnv(), ...env },
    stdio: ['ignore', quiet ? 'pipe' : 'inherit', quiet ? 'pipe' : 'inherit'],
    // Windows starts a .bat only with a shell. Nothing that others wrote goes in there
    shell: tool.endsWith('.bat'),
  });
  [child.stdout, child.stderr].forEach((stream) => {
    stream?.on('data', (part: Buffer) => {
      parts.push(part);
    });
  });
  const { promise, resolve: end, reject } = Promise.withResolvers<number | null>();
  child.once('error', reject).once('close', end);
  const code = await promise;
  const text = Buffer.concat(parts).toString('utf8');
  if (code !== 0) throw new Error(`${tool} did not do it${text === '' ? '' : `:\n${text.trim()}`}`);
  return text;
}

/** The newest system comes last. One that is open already is taken before. */
export function chosenOf(
  simulators: readonly Simulator[],
  kind: 'iphone' | 'ipad',
  name: string | undefined,
): Simulator | undefined {
  const fitting = simulators.filter(
    (one) =>
      one.isAvailable &&
      (name === undefined
        ? one.name.toLowerCase().startsWith(kind)
        : one.name === name || one.udid === name),
  );
  return fitting.find(({ state }) => state === 'Booted') ?? fitting.at(-1);
}

async function openOnApple(
  folder: string,
  id: string,
  kind: 'iphone' | 'ipad',
  name: string | undefined,
): Promise<string> {
  if (process.platform !== 'darwin')
    throw new Error('apps for iPhone and iPad can be built only on a Mac, with Xcode');
  const listed = await run(['xcrun', 'simctl', 'list', 'devices', 'available', '--json']).catch(
    (error: unknown) => {
      throw new Error(
        'Xcode is needed, and was not found. Install it from the App Store, and open it once',
        {
          cause: error,
        },
      );
    },
  );
  const all = Object.entries(readJson(Simulators, listed)?.devices ?? {})
    .filter(([system]) => system.includes('iOS'))
    .toSorted(([one], [other]) => one.localeCompare(other, 'en', { numeric: true }))
    .flatMap(([, simulators]) => simulators);
  const simulator = chosenOf(all, kind, name);
  if (simulator === undefined)
    throw new Error(
      `there is no simulator ${name ?? `of an ${kind === 'ipad' ? 'iPad' : 'iPhone'}`}. Add one in Xcode, in Window > Devices and Simulators`,
    );
  const { udid } = simulator;
  await run(
    [
      'xcodebuild',
      '-project',
      'App.xcodeproj',
      '-scheme',
      'App',
      '-configuration',
      'Debug',
      '-quiet',
      '-destination',
      `id=${udid}`,
      '-derivedDataPath',
      'build',
    ],
    { cwd: folder, quiet: false },
  );
  // Waits until it is ready, and does nothing when it is already
  await run(['xcrun', 'simctl', 'bootstatus', udid, '-b']);
  await run(['open', '-a', 'Simulator', '--args', '-CurrentDeviceUDID', udid]);
  const app = join(folder, 'build/Build/Products/Debug-iphonesimulator/App.app');
  await run(['xcrun', 'simctl', 'install', udid, app]);
  await run(['xcrun', 'simctl', 'launch', '--terminate-running-process', udid, id]);
  return simulator.name;
}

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
  /** A simulator by its name, such as `iPhone 17`, or a phone as `adb devices` calls it. Left out, one that is there. */
  on?: string;
};

/** `port`: one of this computer, which the app then reaches as its own. A simulator does so anyway. */
export async function openWith({ app, device, on }: OpenOptions, port?: number): Promise<Opened> {
  const { id, devices } = await madeIn(app);
  if (!devices.includes(device))
    throw new Error(
      `the app in ${app} was not made for ${device}, but for ${devices.join(' and ')}`,
    );
  if (device === 'android')
    return openOnAndroid(resolve(app, 'android'), androidIdOf(id), on, port);
  const name = await openOnApple(resolve(app, 'ios'), id, device, on);
  return { name, end: () => Promise.resolve() };
}

/** Gives the name of what it was opened on. */
export async function open(options: OpenOptions): Promise<string> {
  const { name } = await openWith(options);
  return name;
}
