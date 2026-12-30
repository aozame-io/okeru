/** The functions by which a page moves its window. An installed web app has them, and a web view does nothing for them. */
import { ask, system } from './ask';
import { boundsIn } from './given';
import { okeru, type WindowState } from './system';

export const sized = {
  resizeTo: (width: number, height: number): void =>
    void ask('resize', JSON.stringify([width, height])),
  moveTo: (x: number, y: number): void => void ask('move', JSON.stringify([x, y])),
  async resizeBy(x: number, y: number): Promise<void> {
    const { width, height } = await okeru.getWindowBounds();
    sized.resizeTo(width + x, height + y);
  },
  async moveBy(x: number, y: number): Promise<void> {
    const at = await okeru.getWindowBounds();
    sized.moveTo(at.x + x, at.y + y);
  },
};

/** On Windows, `requestFullscreen()` only fills the window: the web view leaves the rest to whoever has it. */
if (system === 'windows') {
  let before: WindowState = 'normal';
  addEventListener('fullscreenchange', () => {
    void (async () => {
      if (document.fullscreenElement === null) {
        await ask('state', JSON.stringify(before));
        return;
      }
      const { state } = await boundsIn(await ask('state', 'null'));
      before = state;
      await ask('state', JSON.stringify('fullscreen'));
    })();
  });
}

/** What `window.open()` calls the size and the place, and the names that they had before. */
const FEATURES = {
  width: ['width', 'innerwidth'],
  height: ['height', 'innerheight'],
  left: ['left', 'screenx'],
  top: ['top', 'screeny'],
};
/** `width=400,height=300`: only what is a number. */
export function placeIn(features: string): Record<string, number> {
  const said = new Map(
    features
      .toLowerCase()
      .split(/[\s,]+/u)
      .map((feature) => feature.split('='))
      .map(([name = '', value = '']) => [name, Number.parseFloat(value)]),
  );
  const found = Object.entries(FEATURES).flatMap(([name, names]): [string, number][] => {
    const value = names.map((one) => said.get(one)).find((one) => Number.isFinite(one));
    return value === undefined ? [] : [[name, value]];
  });
  return Object.fromEntries(found);
}
/** `open()` for Linux, whose web view does not tell the window where the page wanted the other one. */
export const opening =
  (open: typeof globalThis.open) =>
  (url: string | URL = '', target = '', features = ''): Window | null => {
    const { href, protocol, host } = new URL(url, document.baseURI);
    const place = placeIn(features);
    const isOwn = protocol === location.protocol && host === location.host;
    const isHere = ['_self', '_parent', '_top'].includes(target);
    if (!isOwn || isHere || Object.keys(place).length === 0) return open(url, target, features);
    void ask('open', JSON.stringify({ address: href, place }));
    return null;
  };
