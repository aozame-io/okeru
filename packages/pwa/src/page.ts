/** The page's side: starts the service worker, and says whether the app can be installed or updated. */
import { isMoment } from '../../core/src/shape';
import { ask } from './page/ask';
import { besideManifest } from './page/beside';
import { sendWhenBack } from './page/data';
import { type PwaTexts, showGuide } from './page/guide';
import { isMocked } from './page/mocks';
import { openedAsApp } from './page/opened';
import { relay } from './page/relay';
import { momentIn, reloadBy, reloadWhen } from './page/reload';
import type { Pwa, PwaOptions, PwaState } from './page/state';
import { tellUsed } from './page/used';
import { tellPages } from './page/visited';
import { byHand } from './page/way';
import { appWindow } from './page/window';

export { type AwakeOptions, type AwakeState, keepAwake } from './page/awake';
export { onChanged, outbox, type Outbox } from './page/data';
export { every, type EveryOptions, type Job } from './page/every';
export { toggleFullscreen } from './page/fullscreen';
export { closeNotice, type NoticeMessage, notify, type NotifyOptions } from './page/notify';
export { openedAsApp } from './page/opened';
export {
  canPush,
  type PushServer,
  type PushState,
  renewPush,
  startPush,
  stopPush,
} from './page/push';
export { onReceived, type Received } from './page/receive';
export type { PwaTexts } from './page/guide';
export { askPersist, storageState, type StorageState } from './page/storage';
export type { Pwa, PwaOptions, PwaState } from './page/state';
export { createTask, type Task, type TaskState } from './page/task';
export type { WaitingRequest } from './shared/waiting';

type InstallPrompt = Event & { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> };

const NOTHING = (): void => {
  // There is nothing to stop or to reload on the server
};
const SERVER_STATE: PwaState = {
  canInstall: false,
  way: undefined,
  installed: false,
  ready: false,
  version: undefined,
  until: undefined,
  online: true,
  copied: undefined,
};

/** Asks the browser not to clear the app's data when the device is full. Firefox would put a question to the person. */
function stay(): void {
  // Away from https there is no storage to ask about
  if ('storage' in navigator && !navigator.userAgent.includes('Firefox')) {
    void navigator.storage.persist();
  }
}

function create(options: PwaOptions): Pwa {
  const listeners = new Set<(state: PwaState) => void>();
  const inWindow = openedAsApp();
  let prompt: InstallPrompt | undefined;
  const way = inWindow ? undefined : byHand();
  let state: PwaState = {
    canInstall: way !== undefined,
    way,
    installed: inWindow,
    ready: false,
    version: undefined,
    until: undefined,
    online: navigator.onLine,
    copied: undefined,
  };
  const set = (change: Partial<PwaState>): void => {
    state = { ...state, ...change };
    state.canInstall = state.way !== undefined;
    listeners.forEach((listener) => {
      listener(state);
    });
  };

  if (inWindow) stay();
  addEventListener('online', () => {
    set({ online: true });
  });
  addEventListener('offline', () => {
    set({ online: false });
  });
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the event is not in the types of the DOM
    prompt = event as InstallPrompt;
    set({ way: 'prompt' });
  });
  addEventListener('appinstalled', () => {
    prompt = undefined;
    set({ way: undefined, installed: true });
    stay();
  });

  const updates = appWindow()?.startUpdates?.(options);
  updates?.subscribe(set);

  if ('serviceWorker' in navigator) {
    void watch(options, () => {
      // A page that stays open sees many builds come. It asks once, and the first one sets the limit
      if (state.ready) return;
      const until = momentIn(options.within);
      set({ ready: true, until });
      if (options.reload !== undefined) void reloadWhen(options.reload);
      if (until !== undefined) reloadBy(until);
    });
    const askCopied = async (): Promise<void> => {
      const at = await ask(navigator.serviceWorker.controller, 'okeru:copied');
      if (isMoment(at)) set({ copied: new Date(at) });
    };
    void askCopied();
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
      if (updates === undefined) location.reload();
      else updates.update();
    },
    async install() {
      if (prompt === undefined) {
        if (state.way !== undefined && state.way !== 'prompt') await showGuide(state.way, texts);
        return false;
      }
      const asked = prompt;
      // The browser lets an event ask once
      prompt = undefined;
      const { outcome } = await asked.prompt();
      set({ way: undefined });
      return outcome === 'accepted';
    },
    async forget() {
      if (!('serviceWorker' in navigator)) return;
      // A page reloaded with the shift key has no controller, and the page to sign out may be outside the app's folder
      const registration = await navigator.serviceWorker.getRegistration(
        options.worker ?? besideManifest(),
      );
      await ask(registration?.active, 'okeru:forget');
    },
  };
}

async function watch(
  { worker = besideManifest(), every = 60 }: PwaOptions,
  found: () => void,
): Promise<void> {
  const { serviceWorker } = navigator;
  let controlled = serviceWorker.controller !== null;
  if (controlled) tellPages();
  relay();
  // A page from the server is as new as a build found while it opens. Only one found later is newer than the page.
  let opened = false;
  serviceWorker.addEventListener('controllerchange', () => {
    if (!controlled) {
      controlled = true;
      tellUsed();
      tellPages();
      return;
    }
    const later = opened;
    const askBuild = async (): Promise<void> => {
      const build = await ask(serviceWorker.controller, 'okeru:build');
      if (build === 'old' || (build === 'server' && later)) found();
    };
    void askBuild();
  });

  let registration: ServiceWorkerRegistration | undefined;
  try {
    // The worker of MSW has okeru in it too, once the app is built
    registration = (await isMocked(worker))
      ? await serviceWorker.getRegistration(worker)
      : await serviceWorker.register(worker, { updateViaCache: 'none' });
  } catch (error) {
    // The app goes on as a page that needs the network
    console.warn('okeru: the service worker did not start', error);
    return;
  }
  if (registration === undefined) return;
  sendWhenBack();
  registration.addEventListener('updatefound', () => {
    const { installing } = registration;
    let came = false;
    installing?.addEventListener('statechange', () => {
      if (installing.state === 'installed') came = true;
      if (installing.state === 'redundant' && !came) {
        console.warn(
          'okeru: a version was not kept, because not all of its files came. The console of the service worker says which',
        );
      }
    });
  });
  let looked = Date.now();
  const look = async (): Promise<void> => {
    looked = Date.now();
    try {
      await registration.update();
    } catch {
      // Without a network there is nothing to find
    }
  };
  await look();
  const coming = registration.installing;
  if (coming === null) opened = true;
  else {
    coming.addEventListener('statechange', () => {
      if (coming.state === 'activated' || coming.state === 'redundant') {
        // After the controllerchange that comes with it
        setTimeout(() => {
          opened = true;
        }, 1000);
      }
    });
  }
  // A timer takes no more than this, and would run without a pause
  const pause = Math.min(every > 0 ? every * 60_000 : Infinity, 2 ** 31 - 1);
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

let texts: PwaTexts = {};
let started: Pwa | undefined;
let first: PwaOptions = {};
/** A function that is written into the call is another one each time, so it is only looked whether there was one. */
const isOther = (value: unknown, before: unknown): boolean =>
  typeof value === 'function' ? before === undefined : value !== undefined && value !== before;

/** What a page has while the server draws it. */
const onServer: Pwa = {
  get: () => SERVER_STATE,
  subscribe(listener) {
    listener(SERVER_STATE);
    return NOTHING;
  },
  update: NOTHING,
  install: () => Promise.resolve(false),
  forget: () => Promise.resolve(),
};

/**
 * Starts the app's service worker, and in a window of `@okeru/webview` its updates. Call it once, early; every call returns the same
 * thing, and only the options of the first one count, besides the `texts`.
 */
export function startPwa(options: PwaOptions = {}): Pwa {
  if (typeof document === 'undefined') return onServer;
  // Also those of a later call: what loads the languages may come after the start
  texts = { ...texts, ...options.texts };
  if (started === undefined) {
    started = create(options);
    first = options;
    return started;
  }
  const given = Object.entries({ ...options });
  const passed = given
    // Their texts are not left out
    .filter(([name, value]) => name !== 'texts' && isOther(value, { ...first }[name]))
    .map(([name]) => name);
  if (passed.length > 0) {
    console.warn(
      `okeru: startPwa() was called before, so this call leaves out ${passed.join(', ')}. Give all options to the first call`,
    );
  }
  return started;
}
