/**
 * release.ts が読む、package.json と npm の返事を確かめる。npm に公開するジョブは依存を入れないので、Valibot を使わず手で書く
 * （docs/DATA.md）。読めないものを「まだ出ていない」と読み違えると、出してはいけない版を出すので、必ず止める。
 */

import { type Brand, isText, isTexts, tableOf } from '../packages/core/src/shape';

export type PackageName = string & Brand<'PackageName'>;
/** x.y.z の形かは、release.ts の check が見る */
export type WrittenVersion = string & Brand<'WrittenVersion'>;
export type Manifest = {
  name: PackageName;
  version: WrittenVersion;
  private?: boolean;
  files?: string[];
};

const isName = (value: unknown): value is PackageName =>
  isText(value) && value.length <= 214 && /^(?:@[\w.-]+\/)?[\w.-]+$/u.test(value);
const isVersion = (value: unknown): value is WrittenVersion =>
  isText(value) && value !== '' && value.length <= 256;

export function manifestFrom(value: unknown, where: string): Manifest {
  const { name, version, private: isPrivate, files } = tableOf(value);
  if (!isName(name) || !isVersion(version))
    throw new Error(`${where} の name か version が読めない`);
  if (files !== undefined && !isTexts(files)) throw new Error(`${where} の files が読めない`);
  return {
    name,
    version,
    private: isPrivate === true,
    ...(files === undefined ? {} : { files }),
  };
}

/** npm にあるパッケージの、出ている版 */
export function versionsFrom(value: unknown): string[] {
  const { versions } = tableOf(value);
  if (typeof versions !== 'object' || versions === null)
    throw new Error('npm の返事に versions が無い');
  return Object.keys(versions);
}

/** npm の dist-tag。どの名前も、版を 1 つ指す */
export function tagsFrom(value: unknown): Record<string, string> {
  const tags = Object.entries(tableOf(value)).filter((tag): tag is [string, string] =>
    isText(tag[1]),
  );
  // 名前のあるパッケージには、必ず latest がある
  if (!tags.some(([name]) => name === 'latest'))
    throw new Error('npm の返事に dist-tag の latest が無い');
  return Object.fromEntries(tags);
}
