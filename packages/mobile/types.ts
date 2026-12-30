/** 型の宣言 */
import { join } from 'node:path';

import { writePublishedTypes } from '../core/build/publishedTypes';

const NAMES = ['index', 'inPage', 'config'];

export const writeTypes = (folder: string): Promise<void> =>
  writePublishedTypes({
    entrypoints: NAMES.map((name) => join(import.meta.dir, `src/${name}.ts`)),
    names: NAMES,
    folder,
    mayNeed: (name) => name.startsWith('node:'),
  });
