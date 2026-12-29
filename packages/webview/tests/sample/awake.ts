import { preventSleep } from '../../src/inPage';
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
  const step = async (name: string): Promise<void> => {
    await write(handle, JSON.stringify({ next: name }));
    await until('go');
  };
  try {
    const sleeps = await preventSleep();
    await step('system');
    const goesOff = await preventSleep({ screen: true });
    await step('screen');
    await goesOff();
    await step('system again');
    await sleeps();
    await step('nothing');
    await preventSleep({ screen: true });
    await step('killed');
  } catch (error) {
    await write(handle, JSON.stringify({ next: error instanceof Error ? error.name : error }));
  }
}
