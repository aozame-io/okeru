/** Reloads a page into the newest build: when the app says it may, or at the latest at a moment the app chose. */
const PAUSE = 5000;
const MINUTE = 60_000;

/** Asks the app until it says yes, and then reloads once. Without a network a page of the server would be lost. */
export async function reloadWhen(may: () => boolean | Promise<boolean>): Promise<void> {
  try {
    if (navigator.onLine && (await may())) {
      location.reload();
      return;
    }
  } catch (error) {
    // Nobody is there to reload the page by hand, so it is asked again
    console.warn('okeru: `reload` of startPwa() failed', error);
  }
  setTimeout(() => {
    void reloadWhen(may);
  }, PAUSE);
}

/**
 * The moment that is so many minutes from now. At least one, so that two servers with different builds cannot make a page
 * reload without a pause.
 */
export function momentIn(minutes: number | undefined): Date | undefined {
  if (minutes === undefined) return undefined;
  const at = new Date(Date.now() + Math.max(minutes, 1) * MINUTE);
  // Infinity, and what is not a number, are no moment
  return Number.isNaN(at.getTime()) ? undefined : at;
}

/**
 * Reloads once the moment has passed, whatever the app says. It goes by the clock, since a timer stands still while the
 * device sleeps, and looks as soon as somebody comes back, before they type.
 */
export function reloadBy(moment: Date): void {
  const look = (): void => {
    if (Date.now() < moment.getTime() || !navigator.onLine) return;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', look);
    location.reload();
  };
  const timer = setInterval(look, PAUSE);
  document.addEventListener('visibilitychange', look);
}
