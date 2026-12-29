import { setProgress } from '../../src/inPage';
import { write, type Handle } from './file';
import { seen } from './look';

/** The address of the other window, in which something runs, too. */
export const RUNS = '#runs';
const CHANNEL = 'runs';

export async function runs(): Promise<void> {
  const channel = new BroadcastChannel(CHANNEL);
  channel.addEventListener('message', close);
  await setProgress(0.75);
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel は同じ所のページにしか届かない
  channel.postMessage('runs');
}

/** Marks the icon in every way (../badge.ts looks at it from outside). */
export async function showsBadge(handle: Handle): Promise<void> {
  const step = async (next: string, change: () => Promise<unknown>): Promise<void> => {
    await change();
    await write(handle, JSON.stringify({ next }));
    await seen(handle);
  };
  await step('number', () => navigator.setAppBadge(5));
  await step('dot', () => navigator.setAppBadge());
  await step('progress', async () => {
    await navigator.clearAppBadge();
    await setProgress(0.4);
  });
  const channel = new BroadcastChannel(CHANNEL);
  const heard = new Promise((resolve) => {
    channel.addEventListener('message', resolve, { once: true });
  });
  addEventListener('keydown', () => void window.open(`./index.html${RUNS}`), { once: true });
  await step('press', () => Promise.resolve());
  await step('other', () => heard);
  await step('closed', async () => {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- 同上
    channel.postMessage('close');
    await new Promise((resolve) => {
      setTimeout(resolve, 1500);
    });
  });
  await step('none', () => setProgress(null));
  await write(handle, JSON.stringify({ next: 'end' }));
}
