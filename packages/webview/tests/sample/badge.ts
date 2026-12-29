import { setProgress } from '../../src/inPage';
import { write, type Handle } from './file';
import { seen } from './look';

/** The address of the other window, in which something runs, too. */
export const RUNS = '#runs';
const CHANNEL = 'runs';
const LONGEST = 60_000;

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
  const trail: string[] = [];
  const where = (): string => (document.hasFocus() ? 'in front' : 'not in front');
  const open = (): void => {
    trail.push(window.open(`./index.html${RUNS}`) === null ? 'key, not opened' : 'key, opened');
  };
  addEventListener('keydown', open, { once: true });
  // Says how far it came, if it goes no further: the key, the window, or what that one has to say
  const late = async (): Promise<never> => {
    await new Promise((resolve) => {
      setTimeout(resolve, LONGEST);
    });
    throw new Error(`no word of the other window: ${trail.join(', ')}, ${where()}`);
  };
  await step('press', () => Promise.resolve(trail.push(where())));
  await step('other', () => Promise.race([heard, late()]));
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
