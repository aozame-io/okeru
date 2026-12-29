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
