/** What both kinds of projects are made of. */
import type { Manifest } from '../../core/src/app/manifest';
import type { AppName, Names } from '../../core/src/model/app';
import type { Picture } from '../../core/src/picture/png';
import type { AppId, Build, Language, StoreVersion, Team } from './model/names';
import type { Settings } from './model/options';

export type App = {
  readonly id: AppId;
  readonly name: AppName;
  /** Where there is little room. */
  readonly short: AppName;
  /** `short` in other languages. */
  readonly shorts: Names;
  readonly version: StoreVersion;
  readonly build: Build | undefined;
  readonly lang: Language | undefined;
  readonly orientation: Manifest['orientation'];
  /** Red, green and blue. */
  readonly background: readonly number[];
  readonly allow: Settings['allow'];
  readonly team: Team | undefined;
  readonly devices: Settings['devices'];
  readonly icon: Picture;
  /** The folder with the built web app. */
  readonly page: string;
};

/** The three numbers of the version. */
export function numbersOf(version: StoreVersion): [number, number, number] {
  const [first = 0, second = 0, third = 0] = version
    .replace(/[-+].*$/u, '')
    .split('.')
    .map(Number);
  return [first, second, third];
}

/** Some web apps are only for one side up, and say so in the manifest. */
export const sideOf = ({
  orientation,
}: Pick<App, 'orientation'>): 'portrait' | 'landscape' | undefined =>
  (['portrait', 'landscape'] as const).find((side) => orientation?.startsWith(side) === true);
