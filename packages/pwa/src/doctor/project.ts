/** Looks at package.json and the settings of the framework: is okeru a part of the build, and is it the only one? */
import { spawn } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { PackageJson } from '../../../core/src/model/others';
import { jsonIn, read } from '../../../core/src/model/read';
import { usualEnv } from '../../../core/src/rust/cargo';
import { type Finding, warning } from './finding';

export type Project = {
  /** The names of all dependencies. */
  uses: ReadonlySet<string>;
  scripts: Readonly<Record<string, string>>;
  /** Where okeru is a part of the build: in the settings of the framework, or in a script. */
  wired: 'settings' | 'script' | undefined;
};

/** Other packages that write a service worker or a manifest. */
const OTHERS =
  /^(?:next-pwa|@ducanh2912\/next-pwa|vite-plugin-pwa|@vite-pwa\/.+|serwist|@serwist\/.+|workbox-.+|@angular\/service-worker)$/u;
const SETTINGS = /^(?:vite|nuxt|svelte|astro|next)\.config\.[cm]?[jt]s$/u;
/** `okeru` as a command that finishes a build. */
const COMMAND = /(?:^|[\s;&|/])okeru(?!\s+(?:clean|doctor)\b)(?=$|[\s;&|])/u;
const CLEANS = /\bokeru\s+clean\b|cleanup-sw/u;

async function textOf(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return '';
  }
}

async function wiredIn(root: string, scripts: readonly string[]): Promise<Project['wired']> {
  const names = await readdir(root);
  const settings = await Promise.all(
    names.filter((name) => SETTINGS.test(name)).map((name) => textOf(join(root, name))),
  );
  if (settings.some((text) => text.includes('@okeru/pwa/'))) return 'settings';
  if (scripts.some((script) => COMMAND.test(script))) return 'script';
  // A file such as finish.mjs, which calls finish()
  const run = scripts.flatMap((script) => script.match(/[\w./-]+\.[cm]?[jt]sx?\b/gu) ?? []);
  const texts = await Promise.all(run.map((name) => textOf(join(root, name))));
  return texts.some((text) => text.includes('@okeru/pwa/finish')) ? 'script' : undefined;
}

/** Undefined where there is no package.json. */
export async function projectIn(root: string): Promise<Project | undefined> {
  const text = await textOf(join(root, 'package.json'));
  if (text === '') return undefined;
  let value: unknown;
  try {
    value = jsonIn(text);
  } catch (error) {
    throw new Error('okeru: package.json is not valid JSON', { cause: error });
  }
  const all = read(PackageJson, value);
  if (all === undefined) throw new Error('okeru: package.json has to hold an object');
  const { scripts, dependencies, devDependencies } = all;
  return {
    uses: new Set([...dependencies, ...devDependencies]),
    scripts,
    wired: await wiredIn(root, Object.values(scripts)),
  };
}

/** How okeru becomes a part of the build of this project. */
export function howToWire(uses: ReadonlySet<string>): string {
  if (uses.has('nuxt')) return "Add '@okeru/pwa/nuxt' to `modules` in nuxt.config.ts";
  if (uses.has('@sveltejs/kit') && !uses.has('@sveltejs/adapter-static')) {
    return "Put okeru() of '@okeru/pwa/sveltekit' around the adapter";
  }
  const byScript = ['next', 'astro', '@sveltejs/kit'].some((name) => uses.has(name));
  if (uses.has('vite') && !byScript) {
    return "Add okeru() of '@okeru/pwa/vite' to `plugins` in vite.config.ts";
  }
  return 'Run `okeru` at the end of the script `build` in package.json, such as "next build && okeru"';
}

export function checkProject({ uses, scripts, wired }: Project): Finding[] {
  const others = [...uses].filter((name) => OTHERS.test(name));
  return [
    ...(others.length === 0
      ? []
      : [
          warning(
            `package.json also has ${others.join(', ')}. Two tools that each write a service worker overwrite or replace each other's`,
            'Take the other one out of the build and of package.json: https://aozame-io.github.io/okeru/pwa/moving',
          ),
        ]),
    ...(uses.has('@okeru/okeru')
      ? [
          warning(
            '@okeru/okeru is the old name, which gets no new versions',
            'Install @okeru/pwa instead, and change the name where it is imported',
          ),
        ]
      : []),
    ...(wired === 'script' &&
    scripts['dev'] !== undefined &&
    !Object.values(scripts).some((script) => CLEANS.test(script))
      ? [
          warning(
            'the script `dev` does not clean up. After you tried a build at the same address, the browser goes on showing that build while you develop',
            `Write "dev": "okeru clean && ${scripts['dev']}"`,
          ),
        ]
      : []),
  ];
}

/** Whether git would take a file that a build writes. False too where there is no git. */
export async function inGit(root: string, path: string): Promise<boolean> {
  try {
    const git = spawn('git', ['check-ignore', '--quiet', path], {
      cwd: root,
      env: usualEnv(),
      stdio: 'ignore',
    });
    const code = await new Promise((resolve, reject) => {
      git.once('close', resolve);
      git.once('error', reject);
    });
    // 0 is ignored, 1 is not ignored, and anything else is no repository
    return code === 1;
  } catch {
    return false;
  }
}
