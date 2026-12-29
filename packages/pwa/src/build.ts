import type { Fields } from './received';

export type How = 'network-first' | 'cache-first' | 'stale-while-revalidate';
/** Which answers are kept that are not files of the build, and how they are used. */
export type KeepRule = {
  /** An address, in which * stands for anything. */
  path: string;
  how: How;
  days: number;
  entries: number;
  /** How long 'network-first' waits for the network when there is a copy. */
  seconds: number;
  /** The file that is given when there is neither a network nor a copy. */
  orElse?: string;
  signedIn: boolean;
};

/** Where another app's share arrives, and what its fields are called. */
export type Receiving = { action: string; fields: Fields };

/** From here on a file is big: it is not brought to everyone on the first visit, unless the app says it needs it. */
export const BIG = 5 * 1024 * 1024;

/** One build of an app, as the service worker knows it. Paths are relative to the folder of the worker. */
export type Build = {
  /** Made from what is in the files: another build has another id. */
  id: string;
  files: readonly {
    path: string;
    hash: string;
    /** The addresses a page is opened by, when the file is a page. */
    asked?: readonly string[];
    /** More than BIG. */
    big?: true;
    /** Not brought to everyone: it is kept once it was used. */
    later?: true;
  }[];
  /** The page that is shown without a network for an address that is not a file. */
  offline?: string;
  /** The pages that are shown there instead, by address. The first that fits is taken. */
  offlineAt?: readonly { path: string; page: string }[];
  /** The pages that are shown at addresses that are not files, also with a network. */
  pages?: readonly { path: string; page: string }[];
  /** The addresses the worker leaves alone. */
  ignore?: readonly string[];
  /** The pages of the server that are kept once they were seen. */
  visited?: readonly { path: string; signedIn: boolean }[];
  keep?: readonly KeepRule[];
  /** Where to what is sent waits for a network. */
  resend?: readonly string[];
  /** Set when the page takes what other apps share. The address is written as in the manifest. */
  received?: Receiving;
};
