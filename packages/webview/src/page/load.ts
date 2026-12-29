/** How much the computer has to do. What its processors do is known only between two moments, so each answer is made of two counts. */
import { ask } from './ask';
import { countIn, type Count } from './given';

export type SystemLoad = {
  /** How busy the processors are, all together: from 0 to 1. */
  cpu: number;
  /** In bytes. */
  memory: { used: number; total: number };
  /** In bytes, of the disk with the files of the person. */
  disk: { used: number; total: number };
};

/** Between the two counts of the first answer, in milliseconds. In less time there is little to count. */
const SHORT = 500;
/** To look more often would itself be work for the computer. */
const LEAST = 1000;
const OFTEN = 2000;

export function between(before: Count, { cpu, memory, disk }: Count): SystemLoad {
  const total = cpu.total - before.cpu.total;
  const used = cpu.used - before.cpu.used;
  // A count of a Mac begins again at 0 after some weeks
  return { cpu: total > 0 ? Math.min(Math.max(used / total, 0), 1) : 0, memory, disk };
}
/** `isWatching`: a window that is not seen gets nothing. */
const count = async (isWatching: boolean): Promise<Count | undefined> =>
  countIn(await ask('load', JSON.stringify(isWatching)));

export async function loadNow(): Promise<SystemLoad> {
  const before = await count(false);
  await new Promise((resolve) => {
    setTimeout(resolve, SHORT);
  });
  const now = await count(false);
  if (before === undefined || now === undefined) throw new TypeError('the window has not counted');
  return between(before, now);
}

/** Gives what ends it. Nothing is asked while the page is hidden. */
export function watchLoad(tell: (load: SystemLoad) => void, every = OFTEN): () => void {
  const pause = Math.max(every, LEAST);
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Another one each time that it begins, so that an answer that comes late is not taken for a new one. */
  let turn = {};
  const look = async (own: object, before?: Count): Promise<void> => {
    const now = await count(true);
    if (own !== turn) return;
    timer = setTimeout(
      () => void look(own, now),
      before === undefined && now !== undefined ? SHORT : pause,
    );
    // Last, for it may end this or throw
    if (before !== undefined && now !== undefined) tell(between(before, now));
  };
  const begin = (): void => {
    clearTimeout(timer);
    turn = {};
    if (document.visibilityState === 'visible') void look(turn);
  };
  document.addEventListener('visibilitychange', begin);
  begin();
  return () => {
    document.removeEventListener('visibilitychange', begin);
    clearTimeout(timer);
    turn = {};
  };
}
