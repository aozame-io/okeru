/** The mark on the icon of the app, by the names of the web: `navigator.setAppBadge()`. No web view of a system shows one. */
import { ask, system } from './ask';

/** As large as the window wants it (`host/src/menus/badge.rs`). Windows shows it at half of that, or at all of it on a fine screen. */
const SIDE = 32;
/** The taskbar of Windows takes a picture and no number. */
function drawn(count: number | null): number[] {
  const canvas = new OffscreenCanvas(SIDE, SIDE);
  const pen = canvas.getContext('2d');
  if (pen === null) return [];
  const middle = SIDE / 2;
  pen.fillStyle = '#c42b1c';
  pen.beginPath();
  pen.arc(middle, middle, count === null ? SIDE / 4 : middle, 0, 2 * Math.PI);
  pen.fill();
  if (count !== null) {
    const text = count > 99 ? '99+' : String(count);
    pen.fillStyle = '#fff';
    pen.font = `600 ${String([24, 20, 15][text.length - 1])}px 'Segoe UI', sans-serif`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText(text, middle, middle + 1);
  }
  return [...pen.getImageData(0, 0, SIDE, SIDE).data];
}

async function setAppBadge(contents?: number): Promise<void> {
  const count = contents === undefined ? null : Math.trunc(contents);
  if (count !== null && !(count >= 0 && count <= Number.MAX_SAFE_INTEGER))
    throw new TypeError('a badge is a number from 0 on');
  const badge = { count, ...(system === 'windows' ? { picture: drawn(count) } : {}) };
  await ask('badge', JSON.stringify(count === 0 ? null : badge));
}
export const badge = { setAppBadge, clearAppBadge: (): Promise<void> => setAppBadge(0) };
