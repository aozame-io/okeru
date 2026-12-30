/**
 * Puts okeru into the worker of MSW, so that an app that is tried with MSW also opens without a network, updates and
 * gets notifications. Only `mockServiceWorker.js` changes. The worker of okeru, which everybody else gets, never has
 * anything of MSW in it.
 */
/* oxlint-disable no-await-in-loop -- stops at the first file that has it */
import { readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

import { MOCKS_FILE } from '../shared/mocks';
import { besideSource, relaySource } from './workerSource';

const BEGIN = '/* okeru: the worker of MSW begins */';
const END = '/* okeru: the worker of MSW ends */';

/** What `msw init` wrote, also where an earlier build has put okeru around it. */
function alone(text: string): string {
  const from = text.indexOf(BEGIN);
  const to = text.lastIndexOf(END);
  return from === -1 || to === -1 ? text : text.slice(from + BEGIN.length + 1, to - 1);
}

/** The file of the app that brings the part of MSW for the page. The words are still in it after it was made smaller. */
async function withMocks(files: readonly string[]): Promise<string | undefined> {
  // oxlint-disable-next-line no-restricted-syntax -- reads one file at a time, and stops at the first that has it
  for (const file of files) {
    if (!/\.(?:m?js|html)$/u.test(file) || file.endsWith(MOCKS_FILE)) continue;
    const text = await readFile(file, 'utf8');
    if (text.includes('MOCK_ACTIVATE') && text.includes('INTEGRITY_CHECK_REQUEST')) return file;
  }
  return undefined;
}

/** Whether this is the worker of MSW with okeru in it, which only a build that brings MSW to its people has. */
export const isJoined = (text: string): boolean => text.includes(BEGIN);

type Mocks = {
  warnings: string[];
  /** Goes in front of the file that starts the worker, where the app does not call startPwa(). */
  front: string;
  /** The file of MSW, given what is in the worker of okeru. There is none in an app that does not use MSW. */
  files: (worker: string) => readonly (readonly [name: string, text: string])[];
};

export async function mocksOf(
  folder: string,
  names: readonly string[],
  files: readonly string[],
): Promise<Mocks> {
  if (!names.includes(MOCKS_FILE)) return { warnings: [], front: '', files: () => [] };
  const own = alone(await readFile(join(folder, MOCKS_FILE), 'utf8'));
  const by = await withMocks(files);
  // Without its part in the page nobody starts it, and it stays as it was
  if (by === undefined) return { warnings: [], front: '', files: () => [[MOCKS_FILE, own]] };
  return {
    warnings: [
      `MSW is in this build, in ${relative(folder, by)}. That is right for a test. Do not publish it: import MSW only where \`import.meta.env.DEV\` or a mode of your own is true`,
    ],
    front: relaySource,
    files: (worker) => [
      [
        MOCKS_FILE,
        `${besideSource}\n((addEventListener, fetch) => {\n${BEGIN}\n${own}\n${END}\n})(...okeruMocks);\n${worker}`,
      ],
    ],
  };
}
