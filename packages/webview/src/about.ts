/** What is the same in every app. What one app says of itself is in `model/about.ts`. */

/** What an app can say that it uses. The page gets nothing else. */
export const ALLOWABLE = [
  'apps',
  'awake',
  'badge',
  'bluetooth',
  'camera',
  'clipboard',
  'device',
  'identity',
  'idle',
  'load',
  'location',
  'login',
  'microphone',
  'network',
  'notifications',
  'power',
  'screen',
  'secrets',
  'shortcuts',
  'threads',
  'top',
  'tray',
  'usb',
] as const;
type Allowable = (typeof ALLOWABLE)[number];
/** Why the app uses what it uses, in the words of its maker. */
export type Allow = Readonly<Partial<Record<Allowable, string>>>;

/** The picture of a window, which lies beside it when the app has an icon. A Mac takes it from the app instead. */
export const ICON = 'icon.png';
/** Only this tells what was made here from what somebody else has put there. */
export const MARK = 'okeru.json';

/** Where the file goes in a command that signs it. */
export const FILE = '{file}';
