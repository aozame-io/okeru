/** What `pack` and `makeInstaller` are told, checked before anything is written. It also comes from code that has no types. */
import {
  boolean,
  type GenericSchema,
  type InferOutput,
  object,
  type ObjectEntries,
  optional,
  record,
} from 'valibot';

import { DiskPath } from '../../../pwa/src/model/names';
import { checked } from '../../../pwa/src/model/read';
import type { InstallerOptions, PackOptions } from '../options';
import { AppId, Mac, Maker, Reason, Version, What } from './names';

const Pack = object({
  page: DiskPath,
  outdir: DiskPath,
  id: AppId,
  version: optional(Version, '0.0.0'),
  allow: optional(record(What, Reason), {}),
  mac: optional(Mac),
});
const Install = object({
  app: DiskPath,
  outdir: DiskPath,
  maker: optional(Maker),
  choices: optional(boolean(), false),
  license: optional(DiskPath),
  welcome: optional(DiskPath),
  picture: optional(DiskPath),
});

/** Throws for one that is wrong. One that does not exist does nothing, and nobody would know why. */
function settingsOf<const S extends GenericSchema & { entries: ObjectEntries }>(
  model: S,
  options: object,
): InferOutput<S> {
  const found = checked(model, options);
  if ('wrong' in found) throw new Error(found.wrong);
  Object.keys(options)
    .filter((name) => !(name in model.entries))
    .forEach((name) => tell(`there is no option \`${name}\`, so it does nothing`));
  return found.value;
}

export const packSettings = (options: PackOptions): InferOutput<typeof Pack> =>
  settingsOf(Pack, options);
export const installerSettings = (options: InstallerOptions): InferOutput<typeof Install> =>
  settingsOf(Install, options);

/** For whoever makes the app: it is made all the same. */
export const tell = (note: string): void => console.warn(`okeru-webview: ${note}`);
