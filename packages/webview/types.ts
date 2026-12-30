/** 型の宣言。窓が無くても作れるので、ガイドのコードの検査（packages/pwa/e2e/install.test.ts）も使う。 */
import { join } from 'node:path';

import { writePublishedTypes } from '../core/build/publishedTypes';

const NAMES = ['index', 'inPage', 'inPage/helper', 'files', 'config', 'vite', 'test'];

export const writeTypes = (folder: string): Promise<void> =>
  writePublishedTypes({
    entrypoints: NAMES.map((name) => join(import.meta.dir, `src/${name}.ts`)),
    names: NAMES,
    folder,
    mayNeed: (name) => name.startsWith('node:'),
  });
