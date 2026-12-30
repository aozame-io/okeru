import { type AwakeState, preventSleep } from '../../src/inPage';
import { write, type Handle } from './file';

/** Keeps the computer awake in one way after the other. ../awake.ts looks at the system each time, and then writes `go`. */
export async function tryAwake(handle: Handle): Promise<void> {
  const until = async (word: string): Promise<void> => {
    const file = await handle.getFile();
    if ((await file.text()) === word) return;
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    await until(word);
  };
  /** That it was stopped is told to nobody. */
  const heard = (): Promise<void> =>
    new Promise((resolve) => {
      setTimeout(resolve, 500);
    });
  const step = async (name: string): Promise<void> => {
    await write(handle, JSON.stringify({ next: name }));
    await until('go');
  };
  /** Waits until the system has heard of it. */
  const prevent = async (screen: boolean): Promise<() => void> => {
    const { promise, resolve } = Promise.withResolvers<AwakeState>();
    const stop = preventSleep({ screen, onChange: resolve });
    const state = await promise;
    if (state !== 'on') throw new Error(state);
    return stop;
  };
  try {
    const sleeps = await prevent(false);
    await step('system');
    const goesOff = await prevent(true);
    await step('screen');
    goesOff();
    await heard();
    await step('system again');
    sleeps();
    await heard();
    await step('nothing');
    await prevent(true);
    await step('killed');
  } catch (error) {
    await write(
      handle,
      JSON.stringify({ next: error instanceof DOMException ? error.name : String(error) }),
    );
  }
}
