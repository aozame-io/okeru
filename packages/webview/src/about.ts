import type { Cpu } from './thin';

/** `okeru.json`, which lies beside the window: what the window (`host/src/about.rs`) and the installers have to know of the app. */
/** What an app can say that it uses. The page gets nothing else. */
export const ALLOWABLE = [
  'camera',
  'clipboard',
  'location',
  'login',
  'microphone',
  'notifications',
  'screen',
  'shortcuts',
  'tray',
] as const;
export type Allowable = (typeof ALLOWABLE)[number];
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
  readonly allow: readonly Allowable[];
  /** The only kind of Mac that the app runs on, when it does not run on both. */
  readonly mac?: Cpu | undefined;
};
/** The picture of a window, which lies beside it when the app has an icon. A Mac takes it from the app instead. */
export const ICON = 'icon.png';
/** Only this tells what was made here from what somebody else has put there. */
export const MARK = 'okeru.json';

/** What each kind of installer is made of. */
export type Installer = {
  readonly about: About;
  /** What lies beside the window, with it. */
  readonly home: string;
  /** Whoever makes the app. */
  readonly maker: string;
  /** The path of the terms that the app is given out under. */
  readonly license?: string;
  /** Whether whoever installs the app is asked for whom, and where to. */
  readonly choices: boolean;
  /** The path of a PNG picture, which is shown beside or behind what is said. */
  readonly picture?: string;
  /** What is said first. */
  readonly welcome?: string;
  readonly outdir: string;
};
