/** What `pack` and `makeInstaller` are told, checked before anything is written. It also comes from code that has no types. */
import {
  array,
  boolean,
  check,
  type GenericSchema,
  type InferOutput,
  literal,
  maxLength,
  minLength,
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
  unknown,
} from 'valibot';

import { pageOf } from '../../../core/src/app/manifestIn';
import { AppId, AppName, FileEnding, Language, PageAddress } from '../../../core/src/model/app';
import { either } from '../../../core/src/model/either';
import { localized, WhyUsed } from '../../../core/src/model/localized';
import { DiskPath } from '../../../core/src/model/names';
import { checked, type Checked } from '../../../core/src/model/read';
import { text } from '../../../core/src/model/text';
import { FILE } from '../about';
import type { InstallerOptions, PackOptions, WebviewConfig } from '../options';
import {
  CertificateName,
  Command,
  CommandName,
  CommandPart,
  ConnectRules,
  SiteRule,
  FolderName,
  Mac,
  Maker,
  ProfileName,
  ServiceType,
  StoreName,
  StorePublisher,
  StorePublisherName,
  TeamId,
  TimestampAddress,
  Version,
  What,
} from './names';
import { Texts } from './texts';
import { UpdateSettings } from './update';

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
/** Strict: `accept` and others look as if they did something. */
const FileMenu = strictObject({
  name: localized(AppName),
  url: pipe(
    text('WrittenAddress', { min: 1, max: 2000 }),
    transform((url) => pageOf(url)),
    PageAddress,
  ),
  files: pipe(
    array(
      pipe(
        text('WrittenEnding', { min: 1, max: 100 }),
        transform((ending) => ending.replace(/^\./u, '')),
        FileEnding,
      ),
    ),
    check((all) => all.length > 0, "it needs the files that it is for, such as ['.png']"),
  ),
});
const Pack = object({
  page: DiskPath,
  outdir: DiskPath,
  // What is in it is looked at in manifest.ts, where a wrong part stops nothing
  manifest: optional(record(text('Key', { min: 0, max: 1000 }), unknown())),
  icon: optional(DiskPath),
  root: optional(DiskPath),
  id: AppId,
  version: optional(Version, '0.0.0'),
  allow: optional(record(What, WhyUsed), {}),
  mayRun: optional(array(Command)),
  files: optional(FileRules),
  connect: optional(ConnectRules, []),
  sites: optional(array(SiteRule), []),
  services: optional(array(ServiceType), []),
  command: optional(CommandName),
  mac: optional(Mac),
  // As many as `setup.nsi` removes again
  fileMenu: optional(pipe(array(FileMenu), maxLength(16, 'there can be 16 entries at most')), []),
  helper: optional(DiskPath),
  clickThrough: optional(boolean(), false),
  errorLog: optional(boolean(), false),
  texts: optional(Texts),
  update: optional(UpdateSettings),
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
/** Strict: all of it is copied by hand from another place. */
const StoreOptions = strictObject({
  name: StoreName,
  publisher: StorePublisher,
  publisherName: StorePublisherName,
  languages: optional(pipe(array(Language), minLength(1))),
});
export type StoreSettings = InferOutput<typeof StoreOptions>;
const Install = object({
  app: DiskPath,
  outdir: DiskPath,
  maker: optional(Maker),
  choices: optional(boolean(), false),
  license: optional(localized(DiskPath)),
  welcome: optional(localized(DiskPath)),
  picture: optional(DiskPath),
  sign: optional(either(boolean(), SignOptions), false),
  store: optional(StoreOptions),
});

export const Config = object({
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
