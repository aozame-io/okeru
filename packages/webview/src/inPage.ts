/**
 * `@okeru/webview/page`: for the page of an app, what the web has no functions for. In a browser each does nothing, so that one app
 * can be used in both.
 */
import type {
  Argument,
  CommandOptions,
  Result,
  RunningCommand,
  RunOptions,
  Terminal,
  TerminalOptions,
} from './page/programs';
import type { MenuLine, okeru, Tray } from './page/system';

export type {
  Argument,
  CommandOptions,
  Result,
  RunningCommand,
  RunOptions,
  Terminal,
  TerminalOptions,
} from './page/programs';
export type { MenuLine, Tray } from './page/system';

/** The window puts it there (`page.ts`). A browser has none. */
const own = (): typeof okeru | undefined =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 窓が置いたもの。型はこのパッケージの中で合わせてある
  (globalThis as { okeruWindow?: typeof okeru }).okeruWindow;

/** Whether the page is in a window of `@okeru/webview`. */
export const isInWindow = (): boolean => own() !== undefined;
/** The menus at the top of the window, or on a Mac at the top of the screen. They take the place of the ones before. */
export async function setMenu(menus: readonly MenuLine[]): Promise<void> {
  await own()?.setMenu(menus);
}
/** A picture beside the clock. Nothing (`null`) takes it away. Needs `--allow tray`. */
export async function setTray(tray: Tray | null): Promise<void> {
  await own()?.setTray(tray);
}
/**
 * Keys that work while other apps are in front, such as `{ 'CmdOrCtrl+Shift+K': search }`. They take the place of the ones before.
 * Gives those that could not be had, as another app has them. Needs `--allow shortcuts`.
 */
export async function setShortcuts(
  shortcuts: Readonly<Record<string, () => void>>,
): Promise<string[]> {
  return (await own()?.setShortcuts(shortcuts)) ?? Object.keys(shortcuts);
}
/** Whether the app opens when the person logs in. Needs `--allow login`. */
export async function opensAtLogin(): Promise<boolean> {
  return (await own()?.opensAtLogin()) ?? false;
}
/** `hidden`: the window is not shown then. Ask the person first. Needs `--allow login`. */
export async function setOpensAtLogin(
  isWanted: boolean,
  options: { hidden?: boolean } = {},
): Promise<void> {
  await own()?.setOpensAtLogin(isWanted, options);
}
/** Brings the window to the front. */
export async function showWindow(): Promise<void> {
  await own()?.showWindow();
}
/** The app goes on without it. Needs `--allow tray`, by which it comes back. */
export async function hideWindow(): Promise<void> {
  await own()?.hideWindow();
}

/** For what has to give something back, which a browser cannot. */
function inWindow<T>(task: (window: typeof okeru) => Promise<T>): Promise<T> {
  const window = own();
  if (window !== undefined) return task(window);
  const why = 'a browser runs no programs. Ask isInWindow() first';
  return Promise.reject(new DOMException(why, 'NotSupportedError'));
}
/**
 * Runs a program of the computer and waits for its end: `await runCommand('git', ['status'], { cwd })`. Each argument reaches the program
 * as it is, and no shell reads it. One that ends with another code than 0 is no error here. Needs `--allow any-command`, or the command
 * in `commands`.
 */
export const runCommand = (
  program: string,
  args?: readonly Argument[],
  options?: RunOptions,
): Promise<Result> => inWindow((window) => window.runCommand(program, args, options));
/**
 * Has the shell read a line: `sh` on macOS and Linux, and `cmd.exe` on Windows. Never put anything into it that others have written, such as
 * the name of a file: it could be another command. `runCommand` is made for that. Needs `--allow any-command`.
 */
export const runInShell = (line: string, options?: RunOptions): Promise<Result> =>
  inWindow((window) => window.runInShell(line, options));
/**
 * Begins a program that goes on, and gives what it reads and writes as streams of bytes. It ends with the page. Needs `--allow any-command`, or
 * the command in `commands`.
 */
export const startCommand = (
  program: string,
  args?: readonly Argument[],
  options?: CommandOptions,
): Promise<RunningCommand> => inWindow((window) => window.startCommand(program, args, options));
/**
 * Opens a terminal with the shell of the person, or with `program`. Its output is for something that shows terminals, such as xterm.js.
 * It ends with the page. Needs `--allow any-command`, or for a `program` the command in `commands`.
 */
export const openTerminal = (options?: TerminalOptions): Promise<Terminal> =>
  inWindow((window) => window.openTerminal(options));
