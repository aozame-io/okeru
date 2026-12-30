/**
 * The scripts that open the app from a terminal (`host/src/app/command.rs`). They give the terminal back at once, as the app has a window of
 * its own, and take the app from where they lie themselves.
 */
import type { CommandName } from './model/names';

const lines = (...all: string[]): string => `${all.join('\n')}\n`;

/** By their names. Except on a Mac, the program has the name of the command too: a script of Windows can write no other letters than these. */
export function scriptsOf(
  name: CommandName,
  platform: NodeJS.Platform,
): Readonly<Record<string, string>> {
  if (platform === 'win32') {
    return {
      [`${name}.cmd`]: `@start "" "%~dp0..\\${name}.exe" %*\r\n`,
      // For the terminal that comes with Git
      [name]: lines('#!/bin/sh', `"$(dirname "$0")/../${name}.exe" "$@" >/dev/null 2>&1 &`),
    };
  }
  if (platform === 'darwin') {
    // oxlint-disable-next-line no-template-curly-in-string -- シェルが読む
    const open = 'exec open -a "${own%/Contents/Resources/bin/*}" "$@"';
    return {
      // The Mac itself opens it, so that it does not run twice
      [name]: lines('#!/bin/sh', 'own=$(readlink "$0" || echo "$0")', open),
    };
  }
  return {
    [name]: lines(
      '#!/bin/sh',
      'own=$(dirname "$(dirname "$(readlink -f "$0")")")',
      `setsid "$own/${name}" "$@" </dev/null >/dev/null 2>&1 &`,
    ),
  };
}
