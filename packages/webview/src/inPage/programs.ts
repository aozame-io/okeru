/** Programs of the computer, and terminals. */
import type {
  Argument,
  CommandOptions,
  Result,
  RunningCommand,
  RunOptions,
  Terminal,
  TerminalOptions,
} from '../page/programs';
import type { okeru } from '../page/system';
import { own } from './own';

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
 * in `mayRun`.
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
 * the command in `mayRun`.
 */
export const startCommand = (
  program: string,
  args?: readonly Argument[],
  options?: CommandOptions,
): Promise<RunningCommand> => inWindow((window) => window.startCommand(program, args, options));
/**
 * Opens a terminal with the shell of the person, or with `program`. Its output is for something that shows terminals, such as xterm.js.
 * It ends with the page. Needs `--allow any-command`.
 */
export const openTerminal = (options?: TerminalOptions): Promise<Terminal> =>
  inWindow((window) => window.openTerminal(options));
