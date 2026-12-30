/** Looks at a built folder: is it still what okeru finished? */
import { readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join, sep } from 'node:path';

import type { Found } from '../../../core/src/app/detect';
import type { FileAddress } from '../../../core/src/model/names';
import type { WrittenBuild } from '../build/model/buildFile';
import { buildIn, files, type Finding, isOf, mistake, some, warning } from './finding';
import { mocksInFolder } from './mocks';
import { howToWire, type Project } from './project';

async function bytesOf(path: string): Promise<Uint8Array | undefined> {
  try {
    return await readFile(path);
  } catch {
    return undefined;
  }
}

/** The path of a file in the folder, from its address in the build. */
const pathOf = (address: FileAddress): string =>
  decodeURIComponent(address.slice('./'.length)).replace(/(^|\/)$/u, '$1index.html');

/** SvelteKit's server keeps the pages that are made at the build in a folder beside the one of the files. */
function beside(folder: string): string[] {
  const parts = folder.split(sep);
  const at = parts.lastIndexOf('client');
  return at === -1 ? [] : [parts.with(at, 'prerendered').join(sep)];
}

/** Where a file of the build may be. Where two folders have it, the first is the one that is served. */
function placesOf(path: string, { folder, also = {} }: Found): string[] {
  const others = Object.entries(also).flatMap(([address, other]) => {
    const inside = address.replaceAll(/^\/|\/$/gu, '');
    if (inside === '') return [join(other, path)];
    return path.startsWith(`${inside}/`) ? [join(other, path.slice(inside.length + 1))] : [];
  });
  return [...others, join(folder, path), ...beside(folder).map((other) => join(other, path))];
}

async function firstOf(paths: readonly string[]): Promise<Uint8Array | undefined> {
  const all = await Promise.all(paths.map(bytesOf));
  return all.find((bytes) => bytes !== undefined);
}

async function checkFiles(build: WrittenBuild, found: Found): Promise<Finding[]> {
  const missing: string[] = [];
  const changed: string[] = [];
  // oxlint-disable-next-line no-restricted-syntax -- one after another, so that few of thousands of files are in memory
  for (const { path: address, hash } of build.files) {
    const path = pathOf(address);
    // oxlint-disable-next-line no-await-in-loop -- see above
    const bytes = await firstOf(placesOf(path, found));
    if (bytes === undefined) missing.push(path);
    else if (!isOf(bytes, hash)) changed.push(path);
  }
  const fix =
    'Run okeru last, after everything that writes, renames or deletes files, and on every build';
  return [
    ...(missing.length === 0
      ? []
      : [
          mistake(
            `${files(missing.length)} the service worker keeps cannot be found: ${some(missing)}. It keeps nothing until all of them are there, so the app does not open without a network`,
            `${fix}. If they are in another folder that is served too, name it with --also`,
          ),
        ]),
    ...(changed.length === 0
      ? []
      : [
          mistake(
            `${files(changed.length)} changed after okeru had finished: ${some(changed)}. People who have been there may never get the change`,
            fix,
          ),
        ]),
  ];
}

/** startPwa() looks for sw.js, unless it is told another name. */
async function checkName(
  folder: string,
  names: readonly string[],
  worker: string,
): Promise<Finding[]> {
  if (worker === 'sw.js') return [];
  const texts = await Promise.all(
    names
      .filter((name) => /\.(?:m?js|html)$/u.test(name) && basename(name) !== worker)
      .map((name) => readFile(join(folder, name), 'utf8')),
  );
  if (!texts.some((text) => text.includes('okeru:build'))) return [];
  return texts.some((text) => text.includes(worker))
    ? []
    : [
        mistake(
          `the service worker is called ${worker}, but the page starts sw.js`,
          `Call startPwa({ worker: '/${worker}' }), with the folder of the app in front`,
        ),
      ];
}

/** The folder of the worker: the one that was named, or one in it where the app is served in a folder. */
function placeOf(names: readonly string[], worker: string): string | undefined {
  const all = names.filter((name) => basename(name) === worker);
  return all.toSorted((one, other) => one.length - other.length)[0];
}

export async function checkFolder(
  found: Found,
  worker: string,
  project: Project | undefined,
): Promise<Finding[]> {
  const names = await readdir(found.folder, { recursive: true }).catch(() => []);
  const place = placeOf(names, worker);
  if (place === undefined) {
    return [
      mistake(
        `there is no ${worker} in ${found.folder}, so nothing opens without a network`,
        project !== undefined && project.wired === undefined
          ? howToWire(project.uses)
          : 'Build again, and look for the lines that start with okeru:. If the worker has another name, say it with --worker',
      ),
    ];
  }
  const build = buildIn(await readFile(join(found.folder, place), 'utf8'));
  if (build === 'cleanup') {
    return [
      warning(
        `${worker} is the one of \`okeru clean\`, which takes okeru out of the browsers of everyone who comes`,
        'Build again before you publish. To take okeru out for good, leave it as it is',
      ),
    ];
  }
  if (build === undefined) {
    return [
      mistake(
        `${worker} was not written by okeru`,
        'Something else in the build writes it, before or after okeru. Take that out, and build again',
      ),
    ];
  }
  const folder = join(found.folder, dirname(place));
  const checked = await Promise.all([
    checkFiles(build, { ...found, folder }),
    checkName(found.folder, names, worker),
    mocksInFolder(folder),
  ]);
  return checked.flat();
}

/** A warning only: a build that is started by something else than a script of package.json is not seen. */
export const notWired = ({ uses }: Project): Finding =>
  warning(
    'neither the settings of a framework nor a script in package.json runs okeru',
    `${howToWire(uses)}. If something else runs it, all is well`,
  );
