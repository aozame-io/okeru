/** `okeru.json`, which lies beside the window: what the window (`host/src/about.rs`) and the installers have to know of the app. */
export type Kind = { readonly type: string; readonly endings: readonly string[] };
export type About = {
  readonly id: string;
  readonly name: string;
  /** What the file of the program is called, without `.exe`. */
  readonly program: string;
  readonly version: string;
  /** Where the largest picture is in the page. */
  readonly icon?: string | undefined;
  /** Red, green and blue. */
  readonly background?: readonly number[] | undefined;
  /** The files that the app opens. */
  readonly kinds: readonly Kind[];
};
/** Only this tells what was made here from what somebody else has put there. */
export const MARK = 'okeru.json';
