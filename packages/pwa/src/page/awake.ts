/**
 * Keeps the screen on until the function it returns is called: for a timer, a recipe, a score. The browser lets go of
 * the screen whenever the page is hidden, so it is asked again when the page is back. Where the browser cannot do it, or
 * the battery is low, nothing happens.
 */
export function keepAwake(): () => void {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return () => undefined;
  let wanted = true;
  let asking = false;
  let held: WakeLockSentinel | undefined;
  const hold = async (): Promise<void> => {
    if (!wanted || asking || document.visibilityState !== 'visible') return;
    if (held?.released === false) return;
    asking = true;
    try {
      held = await navigator.wakeLock.request('screen');
      // Stopped in the meantime
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- it can change while the browser is asked
      if (!wanted) await held.release();
    } catch {
      // Refused, such as with a low battery. It is asked again when the page comes back
    } finally {
      asking = false;
    }
  };
  const look = (): void => {
    void hold();
  };
  document.addEventListener('visibilitychange', look);
  look();
  return () => {
    wanted = false;
    document.removeEventListener('visibilitychange', look);
    void held?.release();
  };
}
