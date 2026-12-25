/** What an app adds to being opened without a network: answers to keep, things to send later, and code of its own. */
/* oxlint-disable no-await-in-loop -- stops at the first file that has it */
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';

import type { Build, How, KeepRule, Receiving } from './build';
import type { Manifest } from './manifest';
import type { Fields } from './received';

type Keep = {
  /**
   * 'network-first' asks the network, and gives the copy when there is none. 'stale-while-revalidate' gives the copy at
   * once and renews it for the next time. 'cache-first' never asks again while it has a copy.
   */
  how: How;
  /** How old a copy may get. */
  days?: number;
  /** How many answers stay. The ones not renewed for the longest time go first. */
  entries?: number;
  /** How long 'network-first' waits for a slow network when there is a copy. */
  seconds?: number;
  /** A file of the app that is given when there is neither a network nor a copy, such as a picture. */
  orElse?: string;
  /**
   * Keeps also what the server gave to one signed-in person: answers to requests with an `Authorization` header, and
   * those marked `private`. Call `forget()` of `startPwa()` when the person signs out.
   */
  signedIn?: boolean;
};

export type Extras = {
  /**
   * Answers that are kept for use without a network and are not files of the build, by their address in the folder of the
   * app or a whole one. `*` stands for anything: `{ '/api/*': 'network-first', 'https://images.example.com/*': 'cache-first' }`.
   */
  keep?: Readonly<Record<string, How | Keep>>;
  /**
   * Where to what is sent (POST, PUT, PATCH, DELETE) waits for a network instead of failing, such as '/api/messages'.
   * The page gets the status 202 for it. Each request carries an `Idempotency-Key`, by which the server has to notice
   * one that comes a second time.
   */
  resend?: readonly string[];
  /** A script that is put into the service worker, for what okeru does not do. Its listeners are asked first. */
  addToWorker?: string;
};

const HOWS: readonly string[] = [
  'network-first',
  'cache-first',
  'stale-while-revalidate',
] satisfies How[];

function checkPath(path: string): void {
  if (/[?#]/u.test(path)) {
    throw new Error(`okeru: ${path} has a ? or #, but only the address before it is compared`);
  }
  if (!/^(?:https?:\/\/[^/]+)?\//u.test(path)) {
    throw new Error(
      `okeru: ${path} has to start with /, which is the folder of the app, or be a whole address, such as https://images.example.com/*`,
    );
  }
}

export function rulesOf(
  { keep = {}, resend = [] }: Extras,
  files: ReadonlySet<string>,
  addressOf: (path: string) => string,
): Pick<Build, 'keep' | 'resend'> {
  const rules = Object.entries(keep).map(([path, rule]): KeepRule => {
    checkPath(path);
    const {
      how,
      days = 30,
      entries = 100,
      seconds = 5,
      orElse,
      signedIn = false,
    } = typeof rule === 'string' ? { how: rule } : rule;
    if (!HOWS.includes(how)) {
      throw new Error(`okeru: ${path} is kept '${how}', which is none of ${HOWS.join(', ')}`);
    }
    if (orElse !== undefined && !files.has(orElse)) {
      throw new Error(`okeru: ${orElse}, which stands in for ${path}, is not in the folder`);
    }
    const all: KeepRule = { path, how, days, entries, seconds, signedIn };
    return orElse === undefined ? all : Object.assign(all, { orElse: addressOf(orElse) });
  });
  // oxlint-disable-next-line no-restricted-syntax -- could be a forEach. It stays so that the published files do not change
  for (const path of resend) checkPath(path);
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
  // oxlint-disable-next-line no-restricted-syntax -- stops at the first files that have both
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
export const START = 'okeru-start.js';
export const startSource = (worker: string): string =>
  `if ('serviceWorker' in navigator) navigator.serviceWorker.register(new URL(${JSON.stringify(worker)}, document.currentScript.src), { updateViaCache: 'none' }).catch(console.warn);\n`;
