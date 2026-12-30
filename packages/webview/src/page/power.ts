/** The battery, and the sleep of the computer (`host/src/computer/power.rs`). */
import { ask, isAllowed } from './ask';
import { type PowerInfo, powerIn } from './given';

export type SleepState = 'sleep' | 'wake';

export const powerNow = async (): Promise<PowerInfo> => powerIn(await ask('power'));

function allow(): void {
  if (!isAllowed('power'))
    throw new DOMException('the app does not use the power', 'NotAllowedError');
}

const EVERY = 10_000;
const LEAST = 1000;
/** Tells it at once, and then whenever it has changed. */
export function watchPower(tell: (power: PowerInfo) => void, every = EVERY): () => void {
  allow();
  let last = '';
  let isOver = false;
  const look = async (): Promise<void> => {
    const power = await powerNow();
    const now = JSON.stringify(power);
    if (isOver || now === last) return;
    last = now;
    tell(power);
  };
  const timer = setInterval(() => void look(), Math.max(every, LEAST));
  void look();
  return () => {
    isOver = true;
    clearInterval(timer);
  };
}

/** A Linux that does not say when it sleeps refuses it. Then nothing comes, as on a computer that never sleeps. */
async function listen(): Promise<void> {
  try {
    await ask('watchsleep');
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'NotSupportedError')) throw error;
  }
}
const watchers = new Set<{ readonly tell: (state: SleepState) => void }>();
export function watchSleep(tell: (state: SleepState) => void): () => void {
  allow();
  const watcher = { tell };
  watchers.add(watcher);
  void listen();
  return () => {
    watchers.delete(watcher);
  };
}
/** The window calls it. */
export function okeruSlept(isAsleep: boolean): void {
  watchers.forEach(({ tell }) => {
    tell(isAsleep ? 'sleep' : 'wake');
  });
}
