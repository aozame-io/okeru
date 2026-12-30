/** `okeru.json`, which pack() leaves in the folder with the projects. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { array, type InferOutput, object } from 'valibot';

import { MARK } from '../../../core/src/folder';
import { readJson } from '../../../core/src/model/read';
import { AppId, DeviceName } from './names';

const Made = object({ id: AppId, devices: array(DeviceName) });

export async function madeIn(folder: string): Promise<InferOutput<typeof Made>> {
  const text = await readFile(join(folder, MARK), 'utf8').catch(() => '');
  const made = readJson(Made, text);
  if (made === undefined)
    throw new Error(
      `there is no app in ${folder}. Make it first: npx @okeru/mobile dist --id io.example.app`,
    );
  return made;
}
