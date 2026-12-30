import type { BuildId, FileAddress, Pattern } from '../../../core/src/model/names';
import type { BuildFile } from '../build/model/buildFile';
import type { Days, Entries, How, Seconds } from '../build/model/options';
import type { Fields } from './received';

/** Which answers are kept that are not files of the build, and how they are used. */
export type KeepRule = {
  path: Pattern;
  how: How;
  days: Days;
  entries: Entries;
  /** How long 'network-first' waits for the network when there is a copy. */
  seconds: Seconds;
  /** The file that is given when there is neither a network nor a copy. */
  orElse?: FileAddress;
  signedIn: boolean;
};

/** Where another app's share arrives, and what its fields are called. */
export type Receiving = { action: string; fields: Fields };

/** Which page is shown at an address. */
export type PageRule = { path: Pattern; page: FileAddress };

/** From here on a file is big: it is not brought to everyone on the first visit, unless the app says it needs it. */
export const BIG = 5 * 1024 * 1024;

/** One build of an app, as the service worker knows it. Paths are relative to the folder of the worker. */
export type Build = {
  /** Made from what is in the files: another build has another id. */
  id: BuildId;
  files: readonly BuildFile[];
  /** The page that is shown without a network for an address that is not a file. */
  offline?: FileAddress;
  /** The pages that are shown there instead, by address. The first that fits is taken. */
  offlineAt?: readonly PageRule[];
  /** The pages that are shown at addresses that are not files, also with a network. */
  pages?: readonly PageRule[];
  /** The addresses the worker leaves alone. */
  ignore?: readonly Pattern[];
  /** The pages of the server that are kept once they were seen. */
  visited?: readonly { path: Pattern; signedIn: boolean }[];
  keep?: readonly KeepRule[];
  /** Where to what is sent waits for a network. */
  resend?: readonly Pattern[];
  /** Set when the page takes what other apps share. The address is written as in the manifest. */
  received?: Receiving;
};
