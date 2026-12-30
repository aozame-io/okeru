/** The word that opens the app in a terminal (../openCommand.ts). */
import { hasCommand, setCommand } from '../../src/inPage';
import { write, type Handle } from './file';

const pause = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 100);
  });

/** Goes on once the terminal has opened the other file, and leaves the word there: whatever removes the app takes it away. */
export async function withCommand(handle: Handle): Promise<void> {
  const said: unknown[] = [];
  const set = async (isWanted: boolean): Promise<void> => {
    try {
      await setCommand(isWanted);
      said.push(await hasCommand());
    } catch (error) {
      said.push((error as Error).name);
    }
  };
  said.push(await hasCommand());
  await set(true);
  await set(false);
  await set(true);
  await write(handle, JSON.stringify({ said, next: 'command' }));
  // oxlint-disable-next-line no-restricted-syntax -- ほかのウィンドウが書くまで待つ
  while (localStorage.getItem('through') === null) {
    // oxlint-disable-next-line no-await-in-loop -- 同上
    await pause();
  }
  localStorage.removeItem('through');
  // Nothing else takes it away on a Mac
  if (navigator.userAgent.includes('Macintosh')) await set(false);
  await write(handle, JSON.stringify({ said, next: 'end' }));
  window.close();
}
export function throughCommand(): Promise<void> {
  localStorage.setItem('through', 'yes');
  window.close();
  return Promise.resolve();
}
