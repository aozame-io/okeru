/** Looks for MSW. Mocks are for tests: in what is published, they would answer people in place of the server. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { isJoined } from '../build/mocks';
import { MOCKS_FILE } from '../shared/mocks';
import { type Finding, mistake, warning } from './finding';

const ONLY = 'import MSW only where `import.meta.env.DEV` or a mode of your own is true';

export async function mocksInFolder(folder: string): Promise<Finding[]> {
  const text = await readFile(join(folder, MOCKS_FILE), 'utf8').catch(() => '');
  return isJoined(text)
    ? [
        warning(
          'MSW is in this build, so it can answer in place of your server',
          `That is right for a test. For what you publish, ${ONLY}, and build again`,
        ),
      ]
    : [];
}

export async function mocksOnSite(
  worker: URL,
  ask: (url: URL) => Promise<Response>,
): Promise<Finding[]> {
  const answer = await ask(new URL(MOCKS_FILE, worker)).catch(() => undefined);
  if (answer?.ok !== true || !isJoined(await answer.text())) return [];
  return [
    mistake(
      'MSW was published with the app, so it can answer people in place of your server',
      `To take it out, ${ONLY}, build again, and upload that`,
    ),
  ];
}
