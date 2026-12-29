/** What `pack` and `makeInstaller` are told, checked before anything is written. It also comes from code that has no types. */
import {
  array,
  boolean,
  check,
  type GenericSchema,
  type InferOutput,
  lazy,
  literal,
  object,
  type ObjectEntries,
  omit,
  optional,
  partial,
  pipe,
  record,
  strictObject,
  transform,
  union,
} from 'valibot';

import { DiskPath } from '../../../pwa/src/model/names';
import { checked, type Checked } from '../../../pwa/src/model/read';
import { FILE } from '../about';
import type { InstallerOptions, PackOptions, WebviewConfig } from '../options';
import {
  AppId,
  CertificateName,
  CommandPart,
  FolderName,
  Mac,
  Maker,
  ProfileName,
  Reason,
  TeamId,
  TimestampAddress,
  Version,
  What,
} from './names';

const Folders = pipe(
  union([
    pipe(
      literal('all'),
      transform((all) => [all]),
    ),
    array(FolderName),
  ]),
  // `all` in the one and the other is written in the same way
  transform((all): string[] => [...all]),
);
/** Strict: with a wrong name, the app would not get what its maker thinks. */
const FileRules = strictObject({ read: optional(Folders, []), write: optional(Folders, []) });
const Pack = object({
  page: DiskPath,
  outdir: DiskPath,
  id: AppId,
  version: optional(Version, '0.0.0'),
  allow: optional(record(What, Reason), {}),
  files: optional(FileRules),
  mac: optional(Mac),
});
/** Strict: whoever writes a password into it is to hear that this does nothing. */
const SignOptions = strictObject({
  mac: optional(
    strictObject({
      team: optional(TeamId),
      profile: optional(ProfileName),
      notarize: optional(boolean()),
    }),
  ),
  windows: optional(
    strictObject({
      certificate: optional(CertificateName),
      timestamp: optional(TimestampAddress),
      command: optional(
        pipe(
          array(CommandPart),
          check(
            (parts) => parts.slice(1).some((part) => part.includes(FILE)),
            `it has to have ${FILE} where the file goes that is to be signed`,
          ),
        ),
      ),
    }),
  ),
});
export type SignSettings = InferOutput<typeof SignOptions>;
const Install = object({
  app: DiskPath,
  outdir: DiskPath,
  maker: optional(Maker),
  choices: optional(boolean(), false),
  license: optional(DiskPath),
  welcome: optional(DiskPath),
  picture: optional(DiskPath),
  sign: optional(
    lazy((value) => (typeof value === 'object' ? SignOptions : boolean())),
    false,
  ),
});

const Config = object({
  ...partial(Pack).entries,
  installer: optional(partial(omit(Install, ['app']))),
});
/** The part of `okeru.config.ts`. What does not exist stays in it: pack() and makeInstaller() tell of it. */
export function configOf(value: unknown): Checked<WebviewConfig> {
  const found = checked(Config, value);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it was checked just now
  return 'wrong' in found ? found : { value: value as WebviewConfig };
}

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
