/** What is the same in every app. What one app says of itself is in `model/about.ts`. */

/** What an app can say that it uses. The page gets nothing else. */
export const ALLOWABLE = [
  'any-command',
  'apps',
  'awake',
  'badge',
  'bluetooth',
  'camera',
  'clipboard',
  'device',
  'files',
  'identity',
  'idle',
  'load',
  'location',
  'login',
  'microphone',
  'network',
  'notifications',
  'paste',
  'power',
  'screen',
  'secrets',
  'shortcuts',
  'threads',
  'top',
  'transparent',
  'tray',
  'usb',
] as const;
export type Allowable = (typeof ALLOWABLE)[number];
/** Why the app uses what it uses, in the words of its maker. */
export type Allow = Readonly<Partial<Record<Allowable, string>>>;

/** The folders that an app can name in `files`, by themselves or with a folder in them. */
export const PLACES = [
  'data',
  'desktop',
  'documents',
  'downloads',
  'home',
  'music',
  'pictures',
  'temp',
  'videos',
] as const;

/** The picture of a window, which lies beside it when the app has an icon. A Mac takes it from the app instead. */
export const ICON = 'icon.png';
/** Only this tells what was made here from what somebody else has put there. */
export const MARK = 'okeru.json';
/** The program that comes with the app, beside its window. `host/src/helper.rs` looks for this name. */
export const helperOf = (program: string): string => `${program}-helper`;
/** Of a program. */
export const ENDING = process.platform === 'win32' ? '.exe' : '';

/** Where the file goes in a command that signs it. */
export const FILE = '{file}';
