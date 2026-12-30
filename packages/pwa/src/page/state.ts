/** What startPwa() takes and gives. */
import type { PwaTexts } from './guide';

export type PwaState = {
  /** Whether to show a button that calls install(). It is false once the app is installed, and where it cannot be. */
  canInstall: boolean;
  /**
   * For an app that shows a guide of its own: how the app is installed here: by a button of ours, or by hand in Safari. 'browser' is a page opened inside another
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
  /**
   * Has the browser ask whether to install the app. Where only the person can do it, as in Safari, it shows them how, in the
   * language of the page: in Japanese, in English, or as `texts` of startPwa() say. Gives whether it was installed, which is not known after the guide: `false` then.
   */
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
  /** Other words, or other languages, for what install() shows: `{ close: { ko: '닫기' } }`. */
  texts?: PwaTexts;
};
