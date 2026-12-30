/**
 * What can be said to finish(), the plugins and the command line, as whoever writes it sees it. The models that check it
 * are in model/options.ts. Nothing of theirs is here, since these types are published.
 */
import type { Manifest } from '../../../core/src/app/manifest';

type How = 'network-first' | 'cache-first' | 'stale-while-revalidate';
type Keep = {
  /**
   * 'network-first' asks the network, and gives the copy when there is none. 'stale-while-revalidate' gives the copy at
   * once and renews it for the next time. 'cache-first' never asks again while it has a copy.
   */
  how: How;
  /** How old a copy may get. */
  days?: number;
  /** How many answers stay. The ones not renewed for the longest time go first. */
  entries?: number;
  /** How long 'network-first' waits for a slow network when there is a copy. */
  seconds?: number;
  /** A file of the app that is given when there is neither a network nor a copy, such as a picture. */
  orElse?: string;
  /**
   * Keeps also what the server gave to one signed-in person: answers to requests with an `Authorization` header, and
   * those marked `private`. Call `forget()` of `startPwa()` when the person signs out.
   */
  signedIn?: boolean;
};

type Splash = {
  /** The colour behind the icon where the phone is dark, as #rrggbb. */
  dark?: string;
};

type AppOptions = {
  /**
   * The web app manifest. Left out, the one in the folder is used. Without one, the name is the title of index.html or
   * the name in package.json.
   */
  manifest?: Manifest;
  /**
   * The picture every icon is made of: an SVG, or a square PNG, WebP, AVIF, GIF or JPEG of 512x512 or more. Left out,
   * and where the manifest has no icons, it is the finest of `icon.svg`, `icon.png` and so on in the folder of files that
   * are served as they are (public, or static in SvelteKit). The path is counted from `root`.
   */
  icon?: string;
  /** Makes the screens iPhones and iPads show while the app opens. Every page gets a link for each. */
  splash?: boolean | Splash;
  /** The folder of the app, where its package.json is. In a monorepo, not that of the whole repository. */
  root?: string;
};

type Extras = {
  /**
   * Answers that are kept for use without a network and are not files of the build, by their address in the folder of the
   * app or a whole one. `*` stands for anything: `{ '/api/*': 'network-first', 'https://images.example.com/*': 'cache-first' }`.
   */
  keep?: Readonly<Record<string, How | Keep>>;
  /**
   * Where to what is sent (POST, PUT, PATCH, DELETE) waits for a network instead of failing, such as '/api/messages'.
   * The page gets the status 202 for it. Each request carries an `Idempotency-Key`, by which the server has to notice
   * one that comes a second time.
   */
  resend?: readonly string[];
  /** A script that is put into the service worker, for what okeru does not do. Its listeners are asked first. */
  addToWorker?: string;
};

type Routes = {
  /**
   * The page shown without a network for an address that is not a file. Left out, it is offline.html, 200.html, the
   * one React Router or TanStack Start writes, or index.html where that is the only page, as in a single-page app. Another page for some addresses is
   * `{ '/settings/*': 'settings.html' }`, where the first that fits is taken and '/*' is for the rest.
   */
  offline?: string | Readonly<Record<string, string>>;
  /**
   * The page of the build that is shown at addresses that are not files, at once and without asking the server, such
   * as `{ '/boards/*': 'index.html' }`. The first that fits is taken.
   */
  pages?: Readonly<Record<string, string>>;
  /**
   * Addresses the service worker leaves alone, such as '/api/*'. The browser asks the server for them as if there were
   * no service worker. Goes before everything else that is said about an address.
   */
  ignore?: readonly string[];
};

export type FinishOptions = AppOptions &
  Extras &
  Routes & {
    /** The address the folder is served at. */
    base?: string;
    /**
     * Files the app does not work without, such as '/*.wasm', where `*` stands for anything. They are there without a
     * network from the first visit on, also when they are bigger than 5 MB. Bigger ones are otherwise kept once used.
     */
    needs?: readonly string[];
    /** Says which files are left out of what is kept for use without a network. */
    leaveOut?: (path: string) => boolean;
    /**
     * Other folders whose files are served too, by the address they are served at: a Next.js server serves
     * `.next/static` at `_next/static`, beside `public`.
     */
    also?: Readonly<Record<string, string>>;
    /**
     * Pages your server makes that open again without a network once they were seen, such as '/articles/*'. Of a page
     * the server marks as private, a copy stays on the device only with `signedIn`: call forget() of startPwa() when
     * the person signs out.
     */
    visited?: readonly (string | { path: string; signedIn?: boolean })[];
    /** The name of the service worker in the folder. */
    worker?: string;
  };
