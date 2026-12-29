/** What is the same in every app. What one app says of itself is in `model/about.ts`. */

/** What an app can say that it uses. The page gets nothing else. */
export const ALLOWABLE = [
  'camera',
  'clipboard',
  'files',
  'location',
  'login',
  'microphone',
  'notifications',
  'screen',
  'shortcuts',
  'tray',
] as const;
type Allowable = (typeof ALLOWABLE)[number];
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

/** The processors that a Mac can have. */
export const CPUS = ['arm64', 'x64'] as const;
export type Cpu = (typeof CPUS)[number];

/** The picture of a window, which lies beside it when the app has an icon. A Mac takes it from the app instead. */
export const ICON = 'icon.png';
/** Only this tells what was made here from what somebody else has put there. */
export const MARK = 'okeru.json';

/** Where the file goes in a command that signs it. */
export const FILE = '{file}';
