import { getWindowBounds, setTitleBarHeight, setWindowState } from '../../src/inPage';
import { once } from './bounds';
import { write, type Handle } from './file';
import { onScreen } from './look';

type Overlay = EventTarget & { visible: boolean; getTitlebarAreaRect: () => DOMRect };
type Dot = [number, number];
const isMac = navigator.userAgent.includes('Macintosh');
const later = (long: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, long);
  });

/** Has a bar of its own, which a person uses as any other (../titleBar.ts is the person). */
export async function showsBar(handle: Handle): Promise<void> {
  const { windowControlsOverlay: overlay } = navigator as unknown as {
    windowControlsOverlay: Overlay;
  };
  const bar = document.createElement('div');
  bar.style.cssText = `position: fixed; top: 0; left: var(--titlebar-area-x); width: var(--titlebar-area-width);
    height: var(--titlebar-area-height); background: silver`;
  // As an app writes it: a web view leaves out what it does not know
  const style = document.createElement('style');
  style.textContent = '.bar { app-region: drag; --app-region: drag }';
  bar.className = 'bar';
  document.head.append(style);
  document.body.replaceChildren(bar);
  await setWindowState('normal');
  resizeTo(700, 500);
  moveTo(200, 160);
  await once(({ x, width }) => Math.abs(x - 200) <= 2 && Math.abs(width - 700) <= 2);
  await later(1000);

  const done: Record<string, unknown> = {};
  /** Says from where to where the mouse is to go, and what came of it a moment later. */
  const step = async (next: string, from: Dot, to: Dot = from): Promise<void> => {
    const mouse = [...(await onScreen(...from)), ...(await onScreen(...to))];
    await write(handle, JSON.stringify({ next, mouse, scale: devicePixelRatio }));
    await new Promise<void>((resolve) => {
      const look = async (): Promise<void> => {
        const file = await handle.getFile();
        if ((await file.text()) === 'go') resolve();
        else setTimeout(() => void look(), 100);
      };
      void look();
    });
    await later(1000);
    done[next] = await getWindowBounds();
  };
  const area = (): object => {
    const { x, width, height } = overlay.getTitlebarAreaRect();
    const { left, width: wide, height: high } = bar.getBoundingClientRect();
    return { visible: overlay.visible, said: [x, width, height], bar: [left, wide, high] };
  };
  done['first'] = {
    ...(await getWindowBounds()),
    inside: [innerWidth, innerHeight],
    ...area(),
  };
  const middle: Dot = [innerWidth / 2, 16];
  await step('drag', middle, [middle[0] + 60, middle[1] + 40]);
  await step('twice', middle);
  await setWindowState('normal');
  await later(1000);
  if (!isMac) {
    await step('upper', [innerWidth / 2, 1], [innerWidth / 2, -29]);
    await step('maximize', [innerWidth - 69, 16]);
    await step('restore', [innerWidth - 69, 16]);
    await step('minimize', [innerWidth - 115, 16]);
    await setWindowState('normal');
    await later(1000);
  }
  let told = 0;
  overlay.addEventListener('geometrychange', () => {
    told += 1;
  });
  await setTitleBarHeight(48);
  done['high'] = area();
  await setTitleBarHeight(0);
  done['none'] = { ...area(), told };
  await setTitleBarHeight(32);
  // An app may put all of its page anew
  document.body.replaceChildren();
  await later(500);
  const last: Dot = isMac ? [16, 16] : [innerWidth - 23, 16];
  const mouse = [...(await onScreen(...last)), ...(await onScreen(...last))];
  await write(handle, JSON.stringify({ ...done, next: 'close', mouse, scale: devicePixelRatio }));
}
