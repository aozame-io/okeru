/** One build of an app, as the service worker knows it. Paths are relative to the folder of the worker. */
export type Build = {
  /** Made from what is in the files: another build has another id. */
  id: string;
  files: readonly {
    path: string;
    hash: string;
    /** The addresses a page is opened by, when the file is a page. */
    asked?: readonly string[];
    /** Too big to bring to everyone: it is kept once it was used. */
    later?: true;
  }[];
  /** The page that is shown without a network for an address that is not a file. */
  offline?: string;
  /** The pages of the server that are kept once they were seen. */
  visited?: readonly { path: string; signedIn: boolean }[];
};
