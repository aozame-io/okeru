/** Builds a project of Xcode and opens the app on a simulator, or on an iPhone or iPad of the person. */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { read, readJson } from '../../core/src/model/read';
import { Phone, Phones, type Simulator, Simulators } from './model/tools';
import { run } from './tool';

type Kind = 'iphone' | 'ipad';
export type AppleTarget = { name: string; udid: string; isPhone: boolean };

/** The newest system comes last. One that is open already is taken before. */
export function chosenOf(
  simulators: readonly Simulator[],
  kind: Kind,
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

/** The iPhones or iPads in what `devicectl` wrote. One that it says too little of is left out. */
export function phonesIn(listed: string, kind: Kind): Phone[] {
  const all = readJson(Phones, listed)?.result.devices ?? [];
  return all.flatMap((one) => {
    const phone = read(Phone, one);
    if (phone === undefined) return [];
    const { deviceType, reality } = phone.hardwareProperties;
    return deviceType.toLowerCase() === kind && reality !== 'simulated' ? [phone] : [];
  });
}

/** Phones write `’` in the name they give themselves, which few keyboards have. */
const plain = (name: string): string => name.normalize('NFC').replaceAll('’', "'").toLowerCase();
export const phoneNamed = (phones: readonly Phone[], name: string): Phone | undefined =>
  phones.find(
    (one) =>
      plain(one.deviceProperties.name) === plain(name) ||
      one.hardwareProperties.udid === name ||
      one.identifier === name,
  );

/** What the person has to do on the phone before an app can get there, or nothing. */
export function missingOn({
  deviceProperties: { name, developerModeStatus },
  connectionProperties: { pairingState, tunnelState } = {},
}: Phone): string | undefined {
  if (pairingState !== undefined && pairingState !== 'paired')
    return `${name} does not know this Mac yet. Connect it with a cable, unlock it, and tap Trust`;
  if (tunnelState === 'unavailable')
    return `${name} cannot be reached. Connect it with a cable, and unlock it`;
  if (developerModeStatus === 'disabled')
    return `${name} takes no apps from Xcode yet. Turn on Developer Mode there, in Settings > Privacy & Security`;
  return undefined;
}

/** It gives JSON only in a file. */
async function phonesOf(kind: Kind): Promise<Phone[]> {
  const folder = await mkdtemp(join(tmpdir(), 'okeru-phones-'));
  try {
    const file = join(folder, 'devices.json');
    await run(['xcrun', 'devicectl', 'list', 'devices', '--json-output', file]);
    return phonesIn(await readFile(file, 'utf8'), kind);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function simulatorsThere(): Promise<Simulator[]> {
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
  return Object.entries(readJson(Simulators, listed)?.devices ?? {})
    .filter(([system]) => system.includes('iOS'))
    .toSorted(([one], [other]) => one.localeCompare(other, 'en', { numeric: true }))
    .flatMap(([, simulators]) => simulators);
}

/** A phone only where the person named it: nothing gets onto one unasked. */
export async function appleTarget(kind: Kind, name: string | undefined): Promise<AppleTarget> {
  if (process.platform !== 'darwin')
    throw new Error('apps for iPhone and iPad can be built only on a Mac, with Xcode');
  const simulators = await simulatorsThere();
  const simulator = chosenOf(simulators, kind, name);
  if (simulator !== undefined)
    return { name: simulator.name, udid: simulator.udid, isPhone: false };
  const what = kind === 'ipad' ? 'iPad' : 'iPhone';
  if (name === undefined)
    throw new Error(
      `there is no simulator of an ${what}. Add one in Xcode, in Window > Devices and Simulators`,
    );
  const phones = await phonesOf(kind);
  const phone = phoneNamed(phones, name);
  if (phone === undefined) {
    const names = [
      ...phones.map((one) => one.deviceProperties.name),
      ...simulators.filter((one) => one.name.toLowerCase().startsWith(kind)).map((one) => one.name),
    ];
    throw new Error(
      `there is no ${what} ${name}. There is: ${[...new Set(names)].join(', ') || 'nothing'}. Your own has the name in its Settings > General > About, and has to be connected`,
    );
  }
  const missing = missingOn(phone);
  if (missing !== undefined) throw new Error(missing);
  return {
    name: phone.deviceProperties.name,
    udid: phone.hardwareProperties.udid,
    isPhone: true,
  };
}

async function build(folder: string, { udid, isPhone }: AppleTarget): Promise<string> {
  const project = 'App.xcodeproj';
  // A simulator takes apps that nobody signed. What Xcode says of this is long, and names no way out
  if (isPhone) {
    const text = await readFile(join(folder, project, 'project.pbxproj'), 'utf8');
    if (!text.includes('DEVELOPMENT_TEAM'))
      throw new Error(
        'an iPhone or iPad of your own opens only apps that a team signed. Say yours as `team` in okeru.config.ts or okeru.config.toml, or with --team, and make the app again. A free Apple Account has one too',
      );
  }
  await run(
    [
      'xcodebuild',
      '-project',
      project,
      '-scheme',
      'App',
      '-configuration',
      'Debug',
      '-quiet',
      '-destination',
      `id=${udid}`,
      '-derivedDataPath',
      'build',
      // Lets Apple know of the app and the phone, as the Run button of Xcode does
      ...(isPhone ? ['-allowProvisioningUpdates', '-allowProvisioningDeviceRegistration'] : []),
    ],
    { cwd: folder, quiet: false },
  );
  const products = isPhone ? 'Debug-iphoneos' : 'Debug-iphonesimulator';
  return join(folder, 'build/Build/Products', products, 'App.app');
}

export async function openOnApple(folder: string, id: string, target: AppleTarget): Promise<void> {
  const { udid, name, isPhone } = target;
  const app = await build(folder, target);
  if (isPhone) {
    const on = ['--device', udid] as const;
    await run(['xcrun', 'devicectl', 'device', 'install', 'app', ...on, app]);
    const start = ['process', 'launch', '--terminate-existing', ...on, id] as const;
    await run(['xcrun', 'devicectl', 'device', ...start]).catch((error: unknown) => {
      throw new Error(
        `the app is on ${name}, but did not open. Unlock it. The first time, also trust your team there, in Settings > General > VPN & Device Management. Then run this again\n${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    });
    return;
  }
  // Waits until it is ready, and does nothing when it is already
  await run(['xcrun', 'simctl', 'bootstatus', udid, '-b']);
  await run(['open', '-a', 'Simulator', '--args', '-CurrentDeviceUDID', udid]);
  await run(['xcrun', 'simctl', 'install', udid, app]);
  await run(['xcrun', 'simctl', 'launch', '--terminate-running-process', udid, id]);
}
