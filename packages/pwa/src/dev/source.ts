/** The worker of a development server, as it is served. */
import { join } from 'node:path';

import { exists } from '../../../core/src/folder';
import { pushWorkerSource } from '../build/workerSource';
import { MOCKED, MOCKS_FILE } from '../shared/mocks';

/** `folder` has the files that are served as they are, where `msw init` puts the worker of MSW. */
export async function devWorker(folder: string, mocked = false): Promise<string> {
  const has = mocked || (await exists(join(folder, MOCKS_FILE)));
  return has ? `globalThis.${MOCKED} = true;\n${pushWorkerSource}` : pushWorkerSource;
}
