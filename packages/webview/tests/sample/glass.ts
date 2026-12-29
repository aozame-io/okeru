import { showWindow } from '../../src/inPage';
import { write, type Handle } from './file';
import { seen } from './look';

/** The address of the window that lies behind the other one, and is green. */
export const BEHIND = '#behind';
const CHANNEL = 'behind';

export function lies(): void {
  document.documentElement.style.background = 'rgb(0 200 0)';
  const channel = new BroadcastChannel(CHANNEL);
  channel.addEventListener('message', close);
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel は同じ所のページにしか届かない
  channel.postMessage('here');
}

/** Lies in front of a green window, and lets it be seen but for a red part (../glass.ts looks at the screen). */
export async function showsGlass(handle: Handle): Promise<void> {
  document.documentElement.style.background = 'transparent';
  const part = document.createElement('div');
  part.style.cssText = 'width: 100px; height: 100px; background: rgb(200 0 0)';
  document.body.style.margin = '0';
  document.body.replaceChildren(part);
  resizeTo(500, 400);
  moveTo(100, 100);
  const channel = new BroadcastChannel(CHANNEL);
  const isBehind = new Promise((resolve) => {
    channel.addEventListener('message', resolve, { once: true });
  });
  const open = (): void =>
    void window.open(`./other.html${BEHIND}`, '', 'width=600,height=500,left=60,top=60');
  addEventListener('keydown', open, { once: true });
  await write(handle, JSON.stringify({ next: 'press' }));
  await isBehind;
  await showWindow();
  await new Promise((resolve) => {
    setTimeout(resolve, 1500);
  });
  /** Where a dot of the page is on the screen. The frame is as wide on the left as on the right, and what is left is above. */
  const at = (x: number, y: number): number[] => {
    const side = (outerWidth - innerWidth) / 2;
    return [screenX + side + x, screenY + outerHeight - innerHeight - side + y];
  };
  const dots = { red: at(50, 50), clear: at(250, 200) };
  await write(handle, JSON.stringify({ next: 'glass', dots, scale: devicePixelRatio }));
  await seen(handle);
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- 同上
  channel.postMessage('close');
  await write(handle, JSON.stringify({ next: 'end' }));
}
