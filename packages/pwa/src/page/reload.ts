/** Reloads a page nobody touches, such as a screen on a wall, into the newest build. */
const PAUSE = 5000;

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
