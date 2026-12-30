/**
 * What okeru says to the people who use the app, for whoever writes it. What it says by itself is in `host/src/app/texts/` and, for the
 * installer, in `installer/texts.ts`. It is checked in `model/texts.ts`.
 */
import type { Localized } from '../../core/src/languages';

/**
 * Each is one text for everyone, or one for each language: `{ ko: '닫기' }`. The texts and the languages that you leave out stay as okeru
 * says them, which is in English, Japanese and Chinese.
 */
export type WebviewTexts = {
  /** Before a window closes that asked for it (`beforeunload`): `Changes that are not saved will be lost.` Its buttons are `close` and `cancel`. */
  unsaved?: Localized;
  /** The button that closes the window, also beside `crashed`, the one that closes the bar to look for words on Linux, and in a menu: `Close`. */
  close?: Localized;
  /** The button that leaves the window open: `Cancel`. */
  cancel?: Localized;
  /** When the page hangs: `The app is not responding. If you reload it, changes that are not saved will be lost.` Its buttons are `wait` and `reload`. */
  frozen?: Localized;
  /** The button that leaves a page that hangs alone: `Wait`. */
  wait?: Localized;
  /** The button that loads a page that hangs anew: `Reload`. */
  reload?: Localized;
  /** When the page has crashed again and again: `The app has stopped several times, so it was not reloaded.` Its buttons are `openAgain` and `close`. */
  crashed?: Localized;
  /** The button that opens a page that has crashed once more: `Open Again`. */
  openAgain?: Localized;
  /** Before a file is saved that was changed elsewhere. `{file}` is its name: `“{file}” was changed somewhere else after it was opened. If you replace it, those changes are lost. Replace it?` */
  changed?: Localized;
  /** On Windows, when an older version still runs: `Another version of this app is open. Close it, and open this one again.` */
  alreadyOpen?: Localized;
  /** On Windows, above the files opened last in the menu of the icon in the taskbar: `Recent`. */
  recent?: Localized;
  /** On Linux, why the computer stays awake, which some desktops show: `The app is working`. */
  working?: Localized;
  /** On a Mac, beside the settings where the person allows something. `{app}` is the name of the app: `1. Find “{app}” in the list, …`. One step on each line. */
  turnOn?: Localized;
  /** The same for settings that have no list with a switch, as in newer versions of macOS: `1. Click + and add “{app}” …`. One step on each line. */
  addApp?: Localized;
  /** In a menu, unless `setMenu()` says another word: `Quit`. */
  quit?: Localized;
  /** In a menu: `Undo`. */
  undo?: Localized;
  /** In a menu: `Redo`. */
  redo?: Localized;
  /** In a menu: `Cut`. */
  cut?: Localized;
  /** In a menu: `Copy`. */
  copy?: Localized;
  /** In a menu: `Paste`. */
  paste?: Localized;
  /** In a menu: `Select All`. */
  selectAll?: Localized;
  /** In a menu: `Find…`. */
  find?: Localized;
  /** In the menu of a Mac, and on a button of the bar to look for words on Linux: `Find Next`. */
  findNext?: Localized;
  /** In the menu of a Mac, and on a button of the bar to look for words on Linux: `Find Previous`. */
  findPrevious?: Localized;
  /** In a menu: `Minimize`. */
  minimize?: Localized;
  /** In a menu: `Full Screen`. */
  fullscreen?: Localized;
  /** In the last menu of a Mac: `Close Window`. */
  closeWindow?: Localized;
  /** In the first menu of a Mac: `Hide {app}`. */
  hide?: Localized;
  /** The name of a menu that every app of a Mac has: `Edit`. */
  edit?: Localized;
  /** The name of a menu that every app of a Mac has: `Window`. */
  window?: Localized;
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
