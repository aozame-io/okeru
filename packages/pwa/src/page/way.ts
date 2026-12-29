/** Apps that open links inside themselves. Most of them say that they are Safari or Chrome too. */
const INSIDE =
  /\bLine\/|Instagram|\bFB(?:AN|AV|_IAB)\b|BytedanceWebview|musical_ly|MicroMessenger|; wv\)/u;

/** Safari installs only by hand, and has no way to ask whether it can. */
export function byHand(): 'ios' | 'mac' | 'browser' | undefined {
  const { userAgent, maxTouchPoints } = navigator;
  if (INSIDE.test(userAgent)) return 'browser';
  // An iPad says it is a Mac
  if (
    /iPhone|iPad|iPod/u.test(userAgent) ||
    (userAgent.includes('Macintosh') && maxTouchPoints > 1)
  ) {
    return 'ios';
  }
  const version = /Macintosh.*Version\/(\d+).*Safari/u.exec(userAgent)?.[1];
  return version !== undefined && Number(version) >= 17 ? 'mac' : undefined;
}
