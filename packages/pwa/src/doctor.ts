/** `okeru doctor`: looks for mistakes that a build cannot see, and says what to do about them. Changes nothing. */
import { isAbsolute, join } from 'node:path';

import { foundIn, onlyOne, type Found } from '../../core/src/app/detect';
import { exists } from '../../core/src/folder';
import { pwaConfigIn } from './configFile';
import { type Finding, mistake, warning } from './doctor/finding';
import { checkFolder, notWired } from './doctor/folder';
import { checkProject, inGit, projectIn } from './doctor/project';
import { checkSite } from './doctor/site';

export type Diagnosis = { looked: string; findings: Finding[]; next?: string };

const ON_SITE =
  'Once it is published, `okeru doctor https://your-app` looks at what the host makes of it';

async function builtIn(root: string, target: string | undefined): Promise<Found | undefined> {
  if (target === undefined) return onlyOne(await foundIn(root), 'look at', root);
  const folder = isAbsolute(target) ? target : join(root, target);
  if (!(await exists(folder))) throw new Error(`okeru: there is no folder ${target}`);
  return { folder };
}

type Told = { root?: string; worker?: string } & Pick<Found, 'also'>;

/** `target` is a folder, the address of a published app, or left out for the project in `root`. */
export async function diagnose(
  target: string | undefined,
  { root = '.', ...told }: Told = {},
): Promise<Diagnosis> {
  const file = await pwaConfigIn(root).catch((error: unknown) =>
    mistake(
      (error instanceof Error ? error.message : String(error)).replace(/^okeru: /u, ''),
      'Correct it. Until then, no build is finished',
    ),
  );
  const wrong = file !== undefined && 'kind' in file ? [file] : [];
  const { worker = 'sw.js', also } = {
    ...(file !== undefined && 'value' in file ? file.value : {}),
    ...told,
  };
  const { findings, ...rest } = await lookAt(target, root, worker, also);
  return { ...rest, findings: [...wrong, ...findings] };
}

async function lookAt(
  target: string | undefined,
  root: string,
  worker: string,
  also: Found['also'],
): Promise<Diagnosis> {
  if (target !== undefined && /^https?:\/\//iu.test(target)) {
    return { looked: target, findings: await checkSite(target, worker) };
  }
  const [found, project] = await Promise.all([builtIn(root, target), projectIn(root)]);
  const ofProject = project === undefined ? [] : checkProject(project);
  if (found === undefined) {
    if (project === undefined) {
      throw new Error('okeru: there is neither a package.json nor a built app here');
    }
    return {
      looked: 'package.json',
      findings: [...(project.wired === undefined ? [notWired(project)] : []), ...ofProject],
      next: 'No built app was found here. Build it and run this again, or name its folder: okeru doctor my-folder',
    };
  }
  const all: Found = {
    ...found,
    ...(also === undefined ? {} : { also: { ...found.also, ...also } }),
  };
  const ofFolder = await checkFolder(all, worker, project);
  // Only a server of Next.js is finished in a folder of the source
  const file = join('public', worker);
  const taken = found.also !== undefined && (await inGit(root, file));
  return {
    looked: found.folder,
    findings: [
      ...ofFolder,
      ...ofProject,
      ...(taken
        ? [
            warning(
              `git does not ignore ${file}, which every build writes anew`,
              `Add ${file} to .gitignore, and run \`git rm --cached ${file}\` if it is in git already`,
            ),
          ]
        : []),
    ],
    next: ON_SITE,
  };
}

const counted = (count: number, name: string): string =>
  `${String(count)} ${name}${count === 1 ? '' : 's'}`;

/** What the command line prints. */
export function textOf({ looked, findings, next }: Diagnosis): string {
  const mistakes = findings.filter(({ kind }) => kind === 'mistake');
  const warnings = findings.filter(({ kind }) => kind === 'warning');
  return [
    ...[...mistakes, ...warnings].map(
      ({ kind, what, fix }) => `${kind === 'mistake' ? '✗' : '!'} ${what}\n  → ${fix}\n`,
    ),
    findings.length === 0
      ? `okeru: nothing wrong was found in ${looked}`
      : `okeru: ${counted(mistakes.length, 'mistake')} and ${counted(warnings.length, 'warning')} in ${looked}`,
    ...(next === undefined || mistakes.length > 0 ? [] : [next]),
  ].join('\n');
}
