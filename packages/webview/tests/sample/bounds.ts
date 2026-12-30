import { getWindowBounds, setWindowState, type WindowBounds } from '../../src/inPage';
import { write, type Handle } from './file';

/** The address of the other window, which only says how it is. */
export const OTHER = '#other';
const CHANNEL = 'windows';
const LONGEST = 10_000;

/** What the bounds are once they are so, or after a while. */
export async function once(
  isIt: (bounds: WindowBounds) => boolean,
  end = Date.now() + LONGEST,
): Promise<WindowBounds> {
  const bounds = await getWindowBounds();
  if (isIt(bounds) || Date.now() > end) return bounds;
  await new Promise((resolve) => {
    setTimeout(resolve, 100);
  });
  return once(isIt, end);
}
const isNear = (one: number, other: number): boolean => Math.abs(one - other) <= 2;

export function tellBounds(): void {
  const channel = new BroadcastChannel(CHANNEL);
  const tell = async (): Promise<void> => {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel は同じ所のページにしか届かない
    channel.postMessage({ bounds: await getWindowBounds(), size: [innerWidth, innerHeight] });
  };
  channel.addEventListener('message', ({ data }) => {
    if (data === 'ask') void tell();
    if (data === 'close') {
      resizeTo(500, 360);
      // A moment later the system has done it
      setTimeout(close, 1500);
    }
  });
  void tell();
}

/** Changes its window in every way, while another one is open that has to stay as it is. */
export async function withBounds(handle: Handle): Promise<void> {
  const channel = new BroadcastChannel(CHANNEL);
  const heard = (): Promise<unknown> =>
    new Promise((resolve) => {
      channel.addEventListener('message', ({ data }) => resolve(data), { once: true });
    });
  const isOpen = heard();
  const open = (): void =>
    void window.open(`./other.html${OTHER}`, '', 'width=420,height=310,left=60,top=70');
  addEventListener('keydown', open, { once: true });
  await write(handle, JSON.stringify({ next: 'another' }));
  await isOpen;
  // The system may still be putting it to its place
  await new Promise((resolve) => {
    setTimeout(resolve, 1000);
  });
  const askOther = (): Promise<unknown> => {
    const answer = heard();
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel は同じ所のページにしか届かない
    channel.postMessage('ask');
    return answer;
  };
  const before = await askOther();
  const first = await getWindowBounds();

  resizeTo(700, 500);
  const small = await once(({ width, height }) => isNear(width, 700) && isNear(height, 500));
  const inside = [innerWidth, innerHeight];
  moveTo(120, 90);
  const moved = await once(({ x, y }) => isNear(x, 120) && isNear(y, 90));
  moveBy(30, 20);
  const further = await once(({ x, y }) => isNear(x, 150) && isNear(y, 110));
  resizeBy(-50, 40);
  const other = await once(({ width, height }) => isNear(width, 650) && isNear(height, 540));
  // Nobody could reach it there, so it stays
  moveTo(90_000, 90_000);
  await setWindowState('maximized');
  const maximized = await once(({ state }) => state === 'maximized');
  await setWindowState('normal');
  const back = await once(({ state, width }) => state === 'normal' && isNear(width, 650));
  await setWindowState('maximized');
  await once(({ state }) => state === 'maximized');
  // Each of both ends that it fills the screen, and the second one must not bring it back
  moveTo(150, 110);
  resizeTo(650, 540);
  await new Promise((resolve) => {
    setTimeout(resolve, 1500);
  });
  const freed = await getWindowBounds();
  // Some desktops leave out a part of the frame while it fills the screen, by which the size is wrong before
  resizeTo(650, 540);
  await once(({ width, height }) => isNear(width, 650) && isNear(height, 540));
  await setWindowState('fullscreen');
  const full = await once(({ state }) => state === 'fullscreen');
  await setWindowState('normal');
  const again = await once(({ state, width }) => state === 'normal' && isNear(width, 650));
  // From the whole screen to its old size, though it was large before
  await setWindowState('maximized');
  await once(({ state }) => state === 'maximized');
  await setWindowState('fullscreen');
  await once(({ state }) => state === 'fullscreen');
  await setWindowState('normal');
  await new Promise((resolve) => {
    setTimeout(resolve, 3000);
  });
  const lowered = await once(({ state, width }) => state === 'normal' && isNear(width, 650));
  await setWindowState('minimized');
  const minimized = await once(({ state }) => state === 'minimized');
  await setWindowState('normal');
  const shown = await once(({ state }) => state === 'normal');
  // The page itself, as a video does it. Only a person may begin it
  const { promise: isFilled, resolve: fill } = Promise.withResolvers<boolean>();
  const begin = async (): Promise<void> => {
    await document.documentElement.requestFullscreen();
    await once(({ state }) => state === 'fullscreen');
    await new Promise((resolve) => {
      setTimeout(resolve, 2000);
    });
    fill(innerWidth >= screen.width && innerHeight >= screen.height);
  };
  const tried = async (): Promise<void> => {
    try {
      await begin();
    } catch (error) {
      await write(handle, JSON.stringify({ error: String(error) }));
    }
  };
  addEventListener('keydown', () => void tried(), { once: true });
  await write(handle, JSON.stringify({ next: 'filled' }));
  const filled = await isFilled;
  await document.exitFullscreen();
  const left = await once(({ state, width }) => state === 'normal' && isNear(width, 650));
  const after = await askOther();
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- 同上
  channel.postMessage('close');
  const all = {
    first,
    small,
    moved,
    further,
    other,
    maximized,
    back,
    freed,
    full,
    again,
    lowered,
    minimized,
    filled,
    left,
  };
  await write(
    handle,
    JSON.stringify({ ...all, shown, inside, others: [before, after], next: 'end' }),
  );
  // The other one goes first
  setTimeout(close, 4000);
}
