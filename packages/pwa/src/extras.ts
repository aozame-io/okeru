/** What an app adds to being opened without a network: answers to keep, things to send later, and code of its own. */
/* oxlint-disable no-await-in-loop -- stops at the first file that has it */
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';

import { object, parse } from 'valibot';

import type { Build, KeepRule, Receiving } from './build';
import type { Manifest } from './manifest';
import { entriesOf, type FileAddress, filePath, type FilePath } from './model/names';
import { Days, Entries, Seconds, type Settings } from './model/options';
import type { Fields } from './received';

/** What is used where the app does not say. */
const USUAL = parse(object({ days: Days, entries: Entries, seconds: Seconds }), {
  days: 30,
  entries: 100,
  seconds: 5,
});

export function rulesOf(
  { keep = {}, resend = [] }: Pick<Settings, 'keep' | 'resend'>,
  files: ReadonlySet<FilePath>,
  addressOf: (path: FilePath) => FileAddress,
): Pick<Build, 'keep' | 'resend'> {
  const rules = entriesOf(keep).map(([path, rule]): KeepRule => {
    const {
      how,
      days = USUAL.days,
      entries = USUAL.entries,
      seconds = USUAL.seconds,
      orElse,
      signedIn = false,
    } = typeof rule === 'string' ? { how: rule } : rule;
    if (orElse !== undefined && !files.has(orElse)) {
      throw new Error(`okeru: ${orElse}, which stands in for ${path}, is not in the folder`);
    }
    const all: KeepRule = { path, how, days, entries, seconds, signedIn };
    return orElse === undefined ? all : Object.assign(all, { orElse: addressOf(orElse) });
  });
  return {
    ...(rules.length === 0 ? {} : { keep: rules }),
    ...(resend.length === 0 ? {} : { resend }),
  };
}

/** The app's own code, closed off so that its names do not meet those of okeru. */
export async function ownCode(path: string | undefined): Promise<string> {
  if (path === undefined) return '';
  const code = `(() => {\n${await readFile(path, 'utf8')}\n})();\n`;
  try {
    // Only read, not run: a mistake here would stop the whole worker, and only the browser's console would say so
    void new Script(code);
  } catch (error) {
    throw new Error(
      `okeru: ${path} cannot go into the service worker. It has to be plain JavaScript in one file, without import or export`,
      { cause: error },
    );
  }
  return code;
}

/** Which parts of okeru the app calls. What they say is in the code also after it was made smaller. */
export async function calledIn(
  files: Iterable<string>,
): Promise<{ startPwa: boolean; onReceived: boolean }> {
  const called = { startPwa: false, onReceived: false };
  // oxlint-disable-next-line no-restricted-syntax -- reads one file at a time, and stops once both are found
  for (const file of files) {
    if (called.startPwa && called.onReceived) break;
    if (!/\.(?:m?js|html)$/u.test(file)) continue;
    const text = await readFile(file, 'utf8');
    called.startPwa ||= text.includes('okeru:build');
    called.onReceived ||= text.includes('okeru:received');
  }
  return called;
}

/** What the worker takes for onReceived(), read from the manifest, so that nobody has to say it twice. */
export function receivingOf(
  { share_target: share }: Manifest,
  taken: boolean,
): { receiving?: Receiving; warnings: string[] } {
  if (share === undefined) return { warnings: [] };
  const posted = share.method?.toUpperCase() === 'POST';
  if (!taken) {
    return {
      warnings: posted
        ? [
            '`share_target` sends a POST, and nothing in the folder calls onReceived(), so your server has to answer it',
          ]
        : [],
    };
  }
  if (!posted) {
    return {
      warnings: [
        "onReceived() gets what is shared only with method 'POST' in `share_target`. With GET it is in the address of the page",
      ],
    };
  }
  const { title, text, url, files } = share.params;
  const fields: Fields = {
    ...(title === undefined ? {} : { title }),
    ...(text === undefined ? {} : { text }),
    ...(url === undefined ? {} : { url }),
    ...(files === undefined ? {} : { files: [files].flat().map(({ name }) => name) }),
  };
  return { receiving: { action: share.action, fields }, warnings: [] };
}

/** Beside the manifest, for a page that does not start the worker by itself. A file, since a page may forbid inline code. */
export const START = filePath('okeru-start.js');
export const startSource = (worker: FilePath): string =>
  `if ('serviceWorker' in navigator) navigator.serviceWorker.register(new URL(${JSON.stringify(worker)}, document.currentScript.src), { updateViaCache: 'none' }).catch(console.warn);\n`;
