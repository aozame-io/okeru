import {
  appWindows,
  droppedAt,
  type DroppedAt,
  getWindowBounds,
  onSent,
  onWindowsChanged,
  openWindow,
  sendToWindow,
  windowId,
  type WindowBounds,
} from '../../src/inPage';
import { lostWhileOpening } from './another';
import { write, type Handle } from './file';

/** The address of the other windows. */
export const TAB = '#tab';
const CHANNEL = 'tabs';
export type Tabs = {
  opened: WindowBounds;
  out: { at: DroppedAt | undefined; to: readonly [number, number]; bounds: WindowBounds };
} & Record<string, unknown>;
type Told = { text?: string; file?: Handle; home?: string; does?: 'close' | 'fail' };

const pause = (long: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, long);
  });
const failureOf = async (task: Promise<unknown>): Promise<unknown> => {
  try {
    await task;
    return 'nothing failed';
  } catch (error) {
    return error;
  }
};
const nameOf = (error: unknown): string => (error instanceof Error ? error.name : String(error));

/** A window that gets a tab. It says to the first one what has come. */
export function takeTabs(): void {
  document.title = 'other';
  const channel = new BroadcastChannel(CHANNEL);
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel は同じ所のページにしか届かない
  channel.postMessage('hello');
  document.body.style.cssText = 'margin: 0; height: 100vh; background: #cde';
  let home = '';
  document.body.addEventListener('dragover', (event) => event.preventDefault());
  document.body.addEventListener('drop', (event) => {
    event.preventDefault();
    const tab = event.dataTransfer?.getData('application/x-tab');
    void (async () => sendToWindow(home, { tab, to: document.title }))();
  });
  onSent(async (data) => {
    const told = data as Told;
    if (told.does === 'fail') throw new Error('no room');
    if (told.does === 'close') {
      setTimeout(() => window.close(), 100);
      return;
    }
    home = told.home ?? '';
    const { file } = told;
    if (file !== undefined) await write(file, 'by the other');
    // It hears that this has arrived only after the end of this, so it does not wait for the answer
    void sendToWindow(home, {
      text: told.text,
      name: file?.name,
      bounds: { ...(await getWindowBounds()), width: innerWidth, height: innerHeight },
    });
  });
}

export async function withTabs(handle: Handle): Promise<void> {
  document.title = 'tabs';
  const tab = document.createElement('div');
  tab.draggable = true;
  tab.textContent = 'tab';
  tab.style.cssText = 'position: fixed; inset: 0 auto auto 0; width: 120px; height: 60px';
  tab.style.background = '#fc8';
  document.body.append(tab);
  tab.addEventListener('dragstart', (event) => {
    event.dataTransfer?.setData('application/x-tab', 'moved');
  });
  const heard: ((data: unknown) => void)[] = [];
  onSent((data) => heard.shift()?.(data));
  const next = (): Promise<unknown> =>
    new Promise((resolve) => {
      heard.push(resolve);
    });
  const channel = new BroadcastChannel(CHANNEL);
  const { promise: hello, resolve: greet } = Promise.withResolvers<unknown>();
  channel.addEventListener('message', ({ data }) => greet(data), { once: true });
  moveTo(20, 60);
  resizeTo(420, 300);
  await pause(1000);

  const home = windowId() ?? '';
  const answer = next();
  const place = { left: 480, top: 60, width: 420, height: 300 };
  const other = await openWindow(`./index.html${TAB}`, {
    ...place,
    data: { text: '書きかけ', file: handle, home },
  });
  if (other === undefined) throw new Error('it has no id');
  const { text, name, bounds: opened } = (await answer) as Tabs & { bounds: WindowBounds };
  const file = await handle.getFile();
  const arrived = { text, name, saved: await file.text() };
  const windows = await appWindows();
  const done: Record<string, unknown> = {
    opened,
    arrived,
    channel: await Promise.race([hello, pause(5000)]),
    isHome: windows.find(({ isOwn }) => isOwn)?.id === home,
    listed: windows.map(({ isOwn }) => isOwn).toSorted((one) => (one ? -1 : 1)),
    titles: windows.map(({ title }) => title).toSorted((one, two) => (one < two ? -1 : 1)),
    // A window whose page cannot take what it is opened for does not stay
    refused: String(await failureOf(openWindow(`./index.html${TAB}`, { data: { does: 'fail' } }))),
    failed: String(await failureOf(sendToWindow(other, { does: 'fail' }))),
    outside: nameOf(await failureOf(openWindow('https://example.com/'))),
  };

  const { x, y, width, height } = await getWindowBounds();
  const edge = (width - innerWidth) / 2;
  const from = [x + edge + 40, y + height - edge - innerHeight + 30];
  /**
   * Where the last drag went. On a busy computer it is known to have ended only after it was begun again (`untilTaken`), and the
   * second one ends when the page already waits for the next. That one is not to count, and it is known by where it ends.
   */
  let last: readonly number[] = [];
  const isLate = ({ screenX, screenY }: DragEvent): boolean =>
    Math.hypot(screenX - (last[0] ?? Infinity), screenY - (last[1] ?? Infinity)) < 20;
  /** What is known of the drag once it has ended. */
  const drag = async <T>(
    step: string,
    to: readonly [number, number],
    look: (event: DragEvent) => Promise<T>,
  ): Promise<T> => {
    const { promise, resolve } = Promise.withResolvers<T>();
    const end = async (event: DragEvent): Promise<T> => {
      // What it asks of the event is there only now
      const seen = look(event);
      await write(handle, JSON.stringify({ next: `after ${step}` }));
      return seen;
    };
    const once = new AbortController();
    const hear = (event: DragEvent) => {
      if (isLate(event)) return;
      once.abort();
      resolve(end(event));
    };
    tab.addEventListener('dragend', hear, { signal: once.signal });
    await write(handle, JSON.stringify({ next: step, drag: { from, to } }));
    const seen = await promise;
    last = to;
    return seen;
  };
  const middle = [place.left + place.width / 2, place.top + place.height / 2] as const;
  const taken = next();
  const isTaken = await drag('over', middle, droppedAt);
  done['over'] = isTaken ?? (await taken);

  const { promise: isClosed, resolve: close } = Promise.withResolvers<number>();
  const stop = onWindowsChanged((all) => {
    if (all.length === 1) close(all.length);
  });
  await sendToWindow(other, { does: 'close' });
  done['left'] = await isClosed;
  stop();
  done['gone'] = nameOf(await failureOf(sendToWindow(other, {})));

  const to = [500, 480] as const;
  done['out'] = await drag('out', to, async (event) => {
    const at = await droppedAt(event);
    if (at === undefined) return { at, to };
    const said = next();
    await openWindow(`./index.html${TAB}`, { ...at, width: 300, height: 200, data: { home } });
    return { at, to, ...((await said) as object) };
  });
  done['inside'] = await drag('inside', [x + width - 60, y + height - 60], droppedAt);
  done['escape'] = await drag('escape', [700, 300], droppedAt);
  done['lost'] = await lostWhileOpening(handle);
  await write(handle, JSON.stringify({ ...done, next: 'end' }));
}
