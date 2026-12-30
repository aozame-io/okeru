/** Runs programs of the system that have to do what they are asked. */
import { setTimeout as pause } from 'node:timers/promises';

import { ran } from '../../core/src/ran';

export async function run(program: string, ...args: readonly string[]): Promise<string> {
  const { code, out, error } = await ran(program, args);
  const text = [out, error].filter((said) => said !== '').join('\n');
  if (code !== 0) throw new Error(`${program} failed (${String(code)}):\n${text}`);
  return text;
}

/** What macOS answers on a Mac with Intel: EBADARCH, which Node has no name for. */
const WRONG_MAC = -86;
/** Why the window did not open, in words for whoever makes the app. */
export const notOpened = (error: NodeJS.ErrnoException): Error =>
  error.errno === WRONG_MAC
    ? new Error('this app opens only on Macs with Apple silicon, and this one has Intel', {
        cause: error,
      })
    : error;

/** For what the system is not ready for at once. */
export async function again<T>(left: number, task: () => Promise<T>): Promise<T> {
  try {
    return await task();
  } catch (error) {
    if (left === 0) throw error;
    await pause(2000);
    return again(left - 1, task);
  }
}
