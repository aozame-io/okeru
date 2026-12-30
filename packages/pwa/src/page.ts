/** The page's side: starts the service worker, and says whether the app can be installed or updated. */
import { ask } from './page/ask';
import { sendWhenBack } from './page/data';
import { openedAsApp } from './page/opened';
import { momentIn, reloadBy, reloadWhen } from './page/reload';
import { tellUsed } from './page/used';
import { tellPages } from './page/visited';
import { byHand } from './page/way';
import { appWindow } from './page/window';
import { isMoment } from './shape';

export { type AwakeOptions, type AwakeState, keepAwake } from './page/awake';
export { onChanged, outbox, type Outbox } from './page/data';
export { every, type EveryOptions, type Job } from './page/every';
export { toggleFullscreen } from './page/fullscreen';
export { openedAsApp } from './page/opened';
export { canPush, startPush, stopPush } from './page/push';
export { onReceived, type Received } from './page/receive';
export { askPersist, storageState, type StorageState } from './page/storage';
export type { WaitingRequest } from './waiting';

export type PwaState = {
  /**
   * How the app is installed here: by a button of ours, or by hand in Safari. 'browser' is a page opened inside another
   * app, such as LINE or Instagram, where it has to be opened in the real browser first. Undefined when it cannot be.
   */
  way: 'prompt' | 'ios' | 'mac' | 'browser' | undefined;
  /** Whether the app runs in a window of its own, or was installed just now. */
  installed: boolean;
  /** Whether a newer build is here. The page stays as it is until update() or a reload. */
  ready: boolean;
  /** Which one that is, such as `1.3.0`. Only a window of `@okeru/webview` knows it. */
  version: string | undefined;
  /** When the page is reloaded into the newer build at the latest, if `within` was given and one is here. */
  until: Date | undefined;
  online: boolean;
  /** When this page was made, if it is a copy from an earlier visit, shown because there is no network. */
  copied: Date | undefined;
};

export type Pwa = {
  get: () => PwaState;
  /** Calls the listener now and on every change (the contract of a Svelte store). Returns the way to stop. */
  subscribe: (listener: (state: PwaState) => void) => () => void;
  /** Reloads the page into the newest build. In a window of `@okeru/webview` the app opens again as the newer version. */
  update: () => void;
  /** Asks the person to install the app. Only does something when `way` is 'prompt'. */
  install: () => Promise<boolean>;
  /**
   * Drops the copies of what the server sent, and what still waits to be sent. Call it when the person signs out, after
   * the server knows.
   */
  forget: () => Promise<void>;
};

export type PwaOptions = {
  /** The address of the service worker. Left out, it is the sw.js beside the manifest the page links to. */
  worker?: string;
  /** Minutes between looks for a newer build while the page is open. With 0 it only looks when somebody opens or returns to it. */
  every?: number;
  /**
   * For a screen nobody reloads, such as one on a wall. Once a newer build is here, this is asked every few seconds,
   * and the page is reloaded when it says true. What is not saved is lost then, so say false while somebody uses the
   * page, and save before you say true. Without this and `within`, the page is never reloaded by itself.
   */
  reload?: () => boolean | Promise<boolean>;
  /**
   * Minutes after which the page is reloaded into a newer build, counted from when this page found it, also while
   * `reload` says false. `until` of the state says when that is, so tell the person, and save what they typed. It is at
   * least 1. Without a network it waits for one. Left out, there is no such limit.
   */
  within?: number;
};

type InstallPrompt = Event & { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> };

const NOTHING = (): void => {
  // There is nothing to stop or to reload on the server
};
const SERVER_STATE: PwaState = {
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
  let state: PwaState = {
    way: inWindow ? undefined : byHand(),
    installed: inWindow,
    ready: false,
    version: undefined,
    until: undefined,
    online: navigator.onLine,
    copied: undefined,
  };
  const set = (change: Partial<PwaState>): void => {
    state = { ...state, ...change };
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
      if (prompt === undefined) return false;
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

/** Both files are written to the root of the app, which may be in a folder of the site. */
function besideManifest(): string {
  const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  const at = new URL('sw.js', link?.href ?? new URL('/', location.href));
  return at.origin === location.origin ? at.href : '/sw.js';
}

async function watch(
  { worker = besideManifest(), every = 60 }: PwaOptions,
  found: () => void,
): Promise<void> {
  const { serviceWorker } = navigator;
  let controlled = serviceWorker.controller !== null;
  if (controlled) tellPages();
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

  let registration: ServiceWorkerRegistration;
  try {
    registration = await serviceWorker.register(worker, { updateViaCache: 'none' });
  } catch (error) {
    // The app goes on as a page that needs the network
    console.warn('okeru: the service worker did not start', error);
    return;
  }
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

let started: Pwa | undefined;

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
 * thing.
 */
export function startPwa(options: PwaOptions = {}): Pwa {
  if (typeof document === 'undefined') return onServer;
  started ??= create(options);
  return started;
}
