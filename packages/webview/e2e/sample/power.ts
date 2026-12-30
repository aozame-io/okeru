import {
  idleTime,
  powerInfo,
  screens,
  onPowerChanged,
  onSleepChanged,
  type PowerInfo,
  type ScreenInfo,
} from '../../src/inPage';
import { write, type Handle } from './file';

export type Found = {
  power?: PowerInfo | undefined;
  /** What `onPowerChanged()` told until it was ended. */
  told: PowerInfo[];
  /** Asked for again and again. The person of ../power.ts moves the mouse in between. */
  idle: (number | undefined)[];
  screens: ScreenInfo[];
  /** What the web says of the one screen. */
  web: { width: number; height: number; scale: number };
  slept: string[];
  /** The names of the errors. */
  failed: string[];
};
const pause = (long: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, long);
  });

/** Writes what the computer says of itself, and goes on until ../power.ts has seen enough. */
export async function tryPower(handle: Handle): Promise<void> {
  const found: Found = {
    told: [],
    idle: [],
    screens: [],
    web: { width: screen.width, height: screen.height, scale: devicePixelRatio },
    slept: [],
    failed: [],
  };
  const maybe = async (work: () => unknown): Promise<void> => {
    try {
      await work();
    } catch (error) {
      found.failed.push(error instanceof Error ? error.name : String(error));
    }
  };
  await maybe(async () => {
    found.power = await powerInfo();
  });
  await maybe(async () => {
    const stop = onPowerChanged((power) => void found.told.push(power), { everyMs: 1000 });
    await pause(2500);
    stop();
  });
  await maybe(() => {
    onSleepChanged(() => void found.slept.push('ended'))();
    onSleepChanged((state) => void found.slept.push(state));
  });
  await maybe(async () => {
    found.screens = await screens();
  });
  const go = async (left: number): Promise<void> => {
    found.idle.push(await idleTime());
    await write(handle, JSON.stringify(found));
    await pause(500);
    if (left > 0) await go(left - 1);
  };
  await maybe(() => go(60));
  await write(handle, JSON.stringify(found));
}
