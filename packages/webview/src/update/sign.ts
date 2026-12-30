/** Writes what the apps that people have already look for: the newest version, signed. */
import { sign, type KeyObject } from 'node:crypto';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';

import { parse } from 'valibot';

import { read } from '../../../core/src/model/read';
import type { About } from '../model/about';
import { tell } from '../model/options';
import { Release, Told, UpdateFile } from '../model/update';
import { run } from '../run';
import { keyFor } from './key';

const signatureOf = (what: Uint8Array, key: KeyObject): string =>
  sign(null, what, key).toString('hex');

/** Its name, or a plain one where a server would change some letters. */
const nameFor = (name: string, { id, version }: About): string =>
  read(UpdateFile, name) ?? `${id}-${version.replaceAll('+', '-')}${extname(name)}`;

/** Asked for before an installer is made, as that takes a while. Nothing where the app has no `update`. */
export const updateKeyOf = ({ id, update }: About): Promise<KeyObject | undefined> =>
  update === undefined ? Promise.resolve(undefined) : keyFor(id, update.publicKey);

/** `app`: on a Mac, the app itself. What is made for people there is a disk or asks them, and neither can be put in by the app. */
export async function writeUpdate(
  about: About,
  key: KeyObject,
  installer: string,
  app?: string,
): Promise<void> {
  const { id, version, program, update } = about;
  if (update === undefined) return;
  const outdir = dirname(installer);
  const zip = `${program}-${version}.zip`;
  const path = join(outdir, nameFor(app === undefined ? basename(installer) : zip, about));
  if (app !== undefined) await run('ditto', '-c', '-k', '--keepParent', app, path);
  else if (path !== installer) await copyFile(installer, path);
  const bytes = await readFile(path);
  const release = parse(Release, {
    id,
    for: update.file,
    version,
    file: basename(path),
    size: bytes.length,
    signature: signatureOf(bytes, key),
  });
  const signed = JSON.stringify(release);
  const told = parse(Told, { signed, signature: signatureOf(Buffer.from(signed), key) });
  await writeFile(join(outdir, update.file), `${JSON.stringify(told)}\n`);
  tell(
    `for the apps that people have already, put ${basename(path)} and then ${update.file} into ${update.from}`,
  );
}
