/** What `pack` is told, checked before anything is written. It also comes from code that has no types. */
import {
  array,
  type InferOutput,
  minLength,
  object,
  optional,
  partial,
  pipe,
  readonly,
  record,
} from 'valibot';

import { WhyUsed } from '../../../core/src/model/localized';
import { DiskPath } from '../../../core/src/model/names';
import { checked, type Checked } from '../../../core/src/model/read';
import { DEVICES } from '../about';
import type { MobileConfig, PackOptions } from '../options';
import { AppId, Build, DeviceName, StoreVersion, Team, What } from './names';

const Pack = object({
  page: DiskPath,
  outdir: DiskPath,
  id: AppId,
  version: optional(StoreVersion, '0.0.1'),
  build: optional(Build),
  devices: optional(pipe(array(DeviceName), minLength(1), readonly()), [...DEVICES]),
  allow: optional(record(What, WhyUsed), {}),
  icon: optional(DiskPath),
  team: optional(Team),
});
export type Settings = InferOutput<typeof Pack>;

export const Config = partial(Pack);
/** The part of `okeru.config.ts`. What does not exist stays in it: pack() tells of it. */
export function configOf(value: unknown): Checked<MobileConfig> {
  const found = checked(Config, value);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it was checked just now
  return 'wrong' in found ? found : { value: value as MobileConfig };
}

/** For whoever makes the app: it is made all the same. */
export const tell = (note: string): void => console.warn(`okeru-mobile: ${note}`);

/** Throws for one that is wrong. One that does not exist does nothing, and nobody would know why. */
export function settingsOf(options: PackOptions): Settings {
  const found = checked(Pack, options);
  if ('wrong' in found) throw new Error(found.wrong);
  Object.keys(options)
    .filter((name) => !(name in Pack.entries))
    .forEach((name) => tell(`there is no option \`${name}\`, so it does nothing`));
  return found.value;
}
