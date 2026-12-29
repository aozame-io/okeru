/** Pasting into other apps, and the pages of the settings where the person allows what the app uses. */
import type { Allowable } from '../about';
import type { Guide } from '../page/system';
import { own } from './own';

/**
 * Goes to the app that was in front before this one and pastes there: the text, or without one what is in the clipboard already. The text
 * stays in the clipboard, without letters that are orders for a terminal. Gives `false` when nothing was pasted, as when the person went to
 * yet another app, or when another text is on its way. In a browser it is only copied. Needs `--allow paste`.
 */
export async function pasteIntoOtherApp(text?: string): Promise<boolean> {
  const window = own();
  if (window !== undefined) return window.pasteIntoOtherApp(text);
  if (text !== undefined) await navigator.clipboard.writeText(text);
  return false;
}
/** Whether the system lets the app do that. On a Mac the person has to allow it first (`askToPaste`). Needs `--allow paste`. */
export async function mayPaste(): Promise<boolean> {
  return (await own()?.mayPaste()) ?? false;
}
/**
 * Shows the person where to allow it, unless they have. Gives what `mayPaste` gives, at once. On a Mac a frame stands around the settings
 * until then, with the steps beside it: `guide` changes its look, and `false` leaves it away. Needs `--allow paste`.
 */
export async function askToPaste(guide: Guide | false = {}): Promise<boolean> {
  return (await own()?.askToPaste(guide)) ?? false;
}
/**
 * Opens the page of the system's settings where the person allows something that the app uses, by the name that it has in `--allow`.
 * Gives `false` when there is no such page.
 */
export async function openSettings(what: Allowable): Promise<boolean> {
  return (await own()?.openSettings(what)) ?? false;
}
