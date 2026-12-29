/** What is known about the screen. 'off' is while the page is hidden, or after the browser let go by itself. */
export type AwakeState = 'on' | 'off' | 'refused' | 'unsupported';

export type AwakeOptions = {
  /** Called whenever the state changes, and once in a browser that cannot do it. Not after it was stopped. */
  onChange?: (state: AwakeState) => void;
};

/** The ends of a press: the space bar presses a button only when it is let go. */
const PRESSES = ['pointerup', 'keyup'];
/**
 * A button that turns this on and off has to see the state from before it was pressed, and its click comes up to 0.35 seconds
 * after the finger is gone. Browsers count the press for a few seconds, so it is not too late then.
 */
const AFTER_PRESS = 500;

/** Undefined when it was refused, such as with a low battery. It is asked again later. */
async function ask(): Promise<WakeLockSentinel | undefined> {
  try {
    return await navigator.wakeLock.request('screen');
  } catch {
    return undefined;
  }
}

/**
 * Keeps the screen on until the function it returns is called: for a timer, a recipe, a score. The browser lets go of
 * the screen whenever the page is hidden, so it is asked again when the page is back, and while it is not held, also whenever
 * somebody touched the page or pressed a key: Safari allows it only then for the first time. Where the browser cannot do it,
 * or the battery is low, the screen goes off as always, and `onChange` says so.
 */
export function keepAwake({ onChange }: AwakeOptions = {}): () => void {
  if (typeof navigator === 'undefined') return () => undefined;
  if (!('wakeLock' in navigator)) {
    onChange?.('unsupported');
    return () => undefined;
  }
  let wanted = true;
  let asking = false;
  let held: WakeLockSentinel | undefined;
  let state: AwakeState | undefined;
  const say = (now: AwakeState): void => {
    if (!wanted || now === state) return;
    state = now;
    onChange?.(now);
  };
  const hold = async (): Promise<void> => {
    if (!wanted || asking || document.visibilityState !== 'visible') return;
    if (held?.released === false) return;
    asking = true;
    const lock = await ask();
    asking = false;
    if (lock === undefined) {
      // A page that was hidden in the meantime is refused too, which says nothing about the device
      say(document.hidden ? 'off' : 'refused');
      return;
    }
    held = lock;
    // Stopped in the meantime
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- it can change while the browser is asked
    if (!wanted) {
      void lock.release();
      return;
    }
    lock.addEventListener('release', () => {
      say('off');
    });
    say('on');
  };
  const look = (): void => {
    void hold();
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const lookLater = (): void => {
    clearTimeout(timer);
    timer = setTimeout(look, AFTER_PRESS);
  };
  document.addEventListener('visibilitychange', look);
  // Not 'click', which an iPhone sends only for what can be pressed. Caught before the page can stop them
  PRESSES.forEach((name) => {
    document.addEventListener(name, lookLater, true);
  });
  look();
  return () => {
    wanted = false;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', look);
    PRESSES.forEach((name) => {
      document.removeEventListener(name, lookLater, true);
    });
    void held?.release();
  };
}
