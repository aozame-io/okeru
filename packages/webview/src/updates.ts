/** `startUpdates()` of `@okeru/webview/page`. Its words and what they do are those of `startPwa()` (`../../pwa/src/page.ts`). */
import { momentIn } from '../../pwa/src/page/reload';
import type { okeru } from './page/system';

export type UpdateState = {
  /** Whether a newer version is on this computer. The app stays as it is until update(), or until it is closed. */
  ready: boolean;
  /** Which one that is, such as `1.3.0`. */
  version: string | undefined;
  /** When the app goes on as the newer version by itself, if `within` says so. */
  until: Date | undefined;
};
export type Updates = {
  get: () => UpdateState;
  /** Calls the listener now and on every change (the contract of a Svelte store). Returns the way to stop. */
  subscribe: (listener: (state: UpdateState) => void) => () => void;
  /** Closes the windows, and opens the app again as the newer version. A page that would lose something can still say so. */
  update: () => void;
};
export type UpdateOptions = {
  /** Minutes between looks for a newer version while the app is open. With 0 it only looks when somebody opens or returns to it. */
  every?: number;
  /**
   * Minutes after which the app goes on as the newer version, counted from when it was found, also while `reload` says false. It is at
   * least 1. `until` of the state says when that is, so tell the person, and save what they typed. Left out, there is no such limit.
   */
  within?: number;
  /**
   * For an app that nobody closes, such as one on a wall. Once a newer version is here, this is asked every few seconds, and the app
   * goes on as that one when it says true. Say false while somebody uses it, and save before you say true.
   */
  reload?: () => boolean | Promise<boolean>;
};

const MINUTE = 60_000;
/** Between two times that `reload` is asked, and that the clock is looked at. A timer alone stands still while the computer sleeps. */
const PAUSE = 5000;
const NOTHING: UpdateState = { ready: false, version: undefined, until: undefined };

type Window = typeof okeru;

/** Without a network there is nothing to find, and the app goes on as it is. */
const failed = (what: string, error: unknown): void => {
  console.warn(`okeru: ${what}`, error);
};

function create(own: Window | undefined, options: UpdateOptions): Updates {
  const listeners = new Set<(state: UpdateState) => void>();
  let state = NOTHING;
  const update = async (): Promise<void> => {
    if (!state.ready) return;
    try {
      await own?.update();
    } catch (error) {
      failed('the newer version was not put in', error);
    }
  };
  if (own !== undefined) {
    watch(own, options, (version, tried) => {
      const { ready, until } = state;
      state = {
        ready: true,
        version,
        // One that is newer still does not put it off
        until: ready || tried ? until : momentIn(options.within),
      };
      listeners.forEach((listener) => {
        listener(state);
      });
      // It could not be put in a short while ago. The app is not to end again and again for it, but a person may try
      if (!ready && !tried) updateWhen(options.reload, state.until, update);
    });
  }
  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => {
        listeners.delete(listener);
      };
    },
    update() {
      void update();
    },
  };
}

/** Until the app says yes, or its time is up. Then only once: the person may have said that the window is to stay. */
function updateWhen(
  may: (() => boolean | Promise<boolean>) | undefined,
  end: Date | undefined,
  update: () => Promise<void>,
): void {
  if (may === undefined && end === undefined) return;
  let isAsking = false;
  let isDone = false;
  const go = (): void => {
    if (isDone) return;
    isDone = true;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', look);
    void update();
  };
  const ask = async (): Promise<void> => {
    if (may === undefined || isAsking) return;
    isAsking = true;
    try {
      if (await may()) go();
    } catch (error) {
      // Nobody may be there to close the app by hand, so it is asked again
      failed('`reload` of startUpdates() failed', error);
    }
    isAsking = false;
  };
  // An app that takes long to answer does not hold up the time
  const look = (): void => {
    if (end !== undefined && Date.now() >= end.getTime()) go();
    else void ask();
  };
  const timer = setInterval(look, PAUSE);
  document.addEventListener('visibilitychange', look);
  look();
}

function watch(
  own: Window,
  { every = 60 }: UpdateOptions,
  found: (version: string, tried: boolean) => void,
): void {
  let looked = 0;
  let last: string | undefined;
  const look = async (): Promise<void> => {
    looked = Date.now();
    try {
      const newer = await own.newer();
      if (newer === undefined || newer.version === last) return;
      last = newer.version;
      found(newer.version, newer.tried);
    } catch (error) {
      failed('it cannot be known whether there is a newer version', error);
    }
  };
  void look();
  // A timer takes no more than this, and would run without a pause
  const pause = Math.min(every > 0 ? every * MINUTE : Infinity, 2 ** 31 - 1);
  if (every > 0 && every !== Infinity) {
    setInterval(() => {
      void look();
    }, pause);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - looked > Math.min(pause, 600_000))
      void look();
  });
}

let started: Updates | undefined;
/** Every call gives the same one. */
export function start(own: Window | undefined, options: UpdateOptions): Updates {
  // Also where a server draws the page
  if (typeof document === 'undefined') return create(undefined, options);
  started ??= create(own, options);
  return started;
}
