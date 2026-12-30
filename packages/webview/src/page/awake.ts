/** Keeps the computer awake for as long as somebody in the page wants it. */
import type { AwakeOptions } from '../../../pwa/src/page/awake';
import { ask, isAllowed } from './ask';

export type SleepOptions = AwakeOptions & {
  /** Keeps the screen on, too. */
  screen?: boolean;
};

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

export function preventSleep({ screen = false, onChange }: SleepOptions = {}): () => void {
  if (!isAllowed('awake'))
    throw new DOMException('the app does not keep the computer awake', 'NotAllowedError');
  const reason = { screen };
  reasons.add(reason);
  const begin = async (): Promise<void> => {
    try {
      await tellAwake();
      if (reasons.has(reason)) onChange?.('on');
    } catch (error) {
      // It was stopped in the meantime, and then nobody wants to know
      if (!reasons.delete(reason)) return;
      const isMissing = error instanceof DOMException && error.name === 'NotSupportedError';
      onChange?.(isMissing ? 'unsupported' : 'refused');
    }
  };
  void begin();
  return () => {
    if (reasons.delete(reason)) void Promise.allSettled([tellAwake()]);
  };
}
