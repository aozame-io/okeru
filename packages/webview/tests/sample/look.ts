import { getWindowBounds, setAlwaysOnTop, setProgress } from '../../src/inPage';
import { write, type Handle } from './file';
import { refusal } from './menus';

let state = 'none';
export const beat = (now: string): void => {
  state = now;
};
setInterval(() => {
  void fetch(`/beat-${state}-${location.hash.slice(1)}`);
}, 3000);
/** Goes on once whoever looks from outside (../look.ts) has written `go` into the file. */
export async function seen(handle: Handle): Promise<void> {
  beat('asks');
  const file = await handle.getFile();
  beat('reads');
  const text = await file.text();
  beat('waits');
  if (text === 'go') return;
  await new Promise((resolve) => {
    setTimeout(resolve, 100);
  });
  await seen(handle);
}

/** Where a dot of the page is on the screen. The frame is as wide on the left as on the right and below, and what is left is above. */
export async function onScreen(x: number, y: number): Promise<[number, number]> {
  const { x: left, y: top, width, height } = await getWindowBounds();
  const side = (width - innerWidth) / 2;
  return [left + side + x, top + height - innerHeight - side + y];
}

/** Changes how the window looks to the system, one thing after the other. */
export async function showsLook(handle: Handle): Promise<void> {
  const step = async (next: string, change: () => Promise<void>): Promise<void> => {
    await change();
    await write(handle, JSON.stringify({ next }));
    await seen(handle);
  };
  await step('before', () => Promise.resolve());
  await step('top', () => setAlwaysOnTop(true));
  await step('notTop', () => setAlwaysOnTop(false));
  await write(handle, JSON.stringify({ next: 'end' }));
}

/** Of an app that did not say that it does so. */
export async function lookRefused(handle: Handle): Promise<void> {
  const top = await refusal(() => setAlwaysOnTop(true));
  const progress = await refusal(() => setProgress(0.5));
  await write(handle, JSON.stringify({ top, progress, next: 'end' }));
}
