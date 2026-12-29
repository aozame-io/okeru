/** Keeps the computer awake for as long as somebody in the page wants it. */
import { ask, isAllowed } from './ask';

/** Why the computer is to stay awake, one for each that asked. */
const reasons = new Set<{ readonly screen: boolean }>();
let turn: Promise<unknown> = Promise.resolve();
/** One after the other: the window answers two questions at once in any order. */
async function tellAwake(): Promise<void> {
  const before = turn;
  const telling = (async () => {
    await before;
    const all = [...reasons];
    const kind = all.some(({ screen }) => screen) ? 'screen' : 'system';
    await ask('awake', JSON.stringify(all.length === 0 ? null : kind));
  })();
  turn = Promise.allSettled([telling]);
  await telling;
}
// The page before this one in the window may have asked for it
if (isAllowed('awake')) void tellAwake();

export async function preventSleep({ screen = false } = {}): Promise<() => Promise<void>> {
  const reason = { screen };
  reasons.add(reason);
  try {
    await tellAwake();
  } catch (error) {
    reasons.delete(reason);
    throw error;
  }
  return async () => {
    if (reasons.delete(reason)) await tellAwake();
  };
}
