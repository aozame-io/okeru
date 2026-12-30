/** What `startPwa()` does in a window (`../../../pwa/src/page.ts`): looks for newer versions of the app, and goes on as them. */
import { isText, jsonIn, tableOf } from '../../../core/src/shape';
import { momentIn } from '../../../pwa/src/page/reload';
import type { UpdateOptions, Updates, UpdateState } from '../../../pwa/src/page/window';
import { ask } from './ask';
import { wrong } from './given';

/** `tried`: it could not be put in a short while ago. */
type Newer = { readonly version: string; readonly tried: boolean };
async function newerIn(answer: Response): Promise<Newer | undefined> {
  const newer = await jsonIn(answer);
  if (newer === null) return undefined;
  const { version, tried } = tableOf(newer);
  if (!isText(version)) throw wrong();
  return { version, tried: tried === true };
}
/** The newer version that is on this computer now. */
export const newer = async (): Promise<Newer | undefined> => newerIn(await ask('newer'));
export async function putIn(): Promise<void> {
  await ask('update');
}

const MINUTE = 60_000;
/** Between two times that `reload` is asked, and that the clock is looked at. A timer alone stands still while the computer sleeps. */
const PAUSE = 5000;
const NOTHING: UpdateState = { ready: false, version: undefined, until: undefined };

/** Without a network there is nothing to find, and the app goes on as it is. */
const failed = (what: string, error: unknown): void => {
  console.warn(`okeru: ${what}`, error);
};

function create(options: UpdateOptions): Updates {
  const listeners = new Set<(state: UpdateState) => void>();
  let state = NOTHING;
  /** Whether the app is asked already, or its time runs. */
  let isGoing = false;
  const update = async (): Promise<void> => {
    if (!state.ready) return;
    try {
      await putIn();
    } catch (error) {
      failed('the newer version was not put in', error);
    }
  };
  watch(options, (version, tried) => {
    // One that could not be put in a short while ago is left to the person: the app is not to end again and again for it
    const begins = !tried && !isGoing;
    isGoing ||= begins;
    // One that is newer still does not put it off
    state = { ready: true, version, until: begins ? momentIn(options.within) : state.until };
    listeners.forEach((listener) => {
      listener(state);
    });
    if (begins) updateWhen(options.reload, state.until, update);
  });
  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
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
  const askApp = async (): Promise<void> => {
    if (may === undefined || isAsking) return;
    isAsking = true;
    try {
      if (await may()) go();
    } catch (error) {
      // Nobody may be there to close the app by hand, so it is asked again
      failed('`reload` of startPwa() failed', error);
    }
    isAsking = false;
  };
  // An app that takes long to answer does not hold up the time
  const look = (): void => {
    if (end !== undefined && Date.now() >= end.getTime()) go();
    else void askApp();
  };
  const timer = setInterval(look, PAUSE);
  document.addEventListener('visibilitychange', look);
  look();
}

function watch(
  { every = 60 }: UpdateOptions,
  found: (version: string, tried: boolean) => void,
): void {
  let looked = 0;
  let last: Newer | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  const look = async (): Promise<void> => {
    looked = Date.now();
    try {
      const next = await newer();
      if (next === undefined) return;
      // The same one is news only once it may be tried again
      if (next.version === last?.version && (next.tried || !last.tried)) return;
      last = next;
      found(next.version, next.tried);
    } catch (error) {
      // Its maker has not said where newer versions are (`update`), and that is no mistake
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        clearInterval(timer);
        document.removeEventListener('visibilitychange', lookAgain);
        return;
      }
      failed('it cannot be known whether there is a newer version', error);
    }
  };
  // A timer takes no more than this, and would run without a pause
  const pause = Math.min(every > 0 ? every * MINUTE : Infinity, 2 ** 31 - 1);
  if (every > 0 && every !== Infinity) {
    timer = setInterval(() => {
      void look();
    }, pause);
  }
  function lookAgain(): void {
    if (document.visibilityState === 'visible' && Date.now() - looked > Math.min(pause, 600_000))
      void look();
  }
  document.addEventListener('visibilitychange', lookAgain);
  void look();
}

let started: Updates | undefined;
/** Every call gives the same one, also when a page has two copies of `@okeru/pwa`. */
export function startUpdates(options: UpdateOptions): Updates {
  started ??= create(options);
  return started;
}
