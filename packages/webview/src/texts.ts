/**
 * What okeru says to the people who use the app, for whoever writes it. What it says by itself is in
 * `installer/texts.ts`. It is checked in `model/texts.ts`.
 */
import type { Localized } from '../../core/src/languages';

/**
 * Each is one text for everyone, or one for each language: `{ ko: '닫기' }`. The texts and the languages that you leave out stay as okeru
 * says them, which is in English, Japanese and Chinese.
 */
export type WebviewTexts = {
  /** What the installer for Windows says besides what every installer says. It is also in the languages that only these have. */
  installer?: InstallerTexts;
};
export type InstallerTexts = {
  /** When the app is open: `The app is open. Close it, and try again.` */
  isOpen?: Localized;
  /** On the last page: `Put a shortcut on the desktop`. */
  desktop?: Localized;
  /** `The app cannot be put into this folder. Choose another one.` */
  wrongFolder?: Localized;
  /** With `choices`, above the page that asks for whom the app is: `Who is it for?` */
  forWhom?: Localized;
  /** Under it: `Choose who can use the app on this computer.` */
  forWhomMore?: Localized;
  /** To choose there: `Only for me`. */
  onlyMe?: Localized;
  /** To choose there: `For everyone who uses this computer (an administrator has to allow it)`. */
  everyone?: Localized;
};
