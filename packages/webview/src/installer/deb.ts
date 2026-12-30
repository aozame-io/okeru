/**
 * A package for Debian, Ubuntu and what is made of them, without any of their tools. The system itself finds the entry for the menu,
 * the icon and the kinds of files once they are there.
 * https://manpages.debian.org/deb.5
 */
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

import { forLinux, withBase } from '../../../core/src/app/languages';
import type { Localized } from '../../../core/src/languages';
import { usualOf } from '../../../core/src/model/localized';
import { helperOf } from '../about';
import type { About, Installer } from '../model/about';
import type { Version } from '../model/names';
import { smallerOnes } from '../pictures';
import { tarOf, type Entry } from './tar';

const pressed = promisify(gzip);
const ICONS = [16, 24, 32, 48, 64, 128, 256, 512];

/** The parts of an `ar`, each at an even place. */
function arOf(
  parts: readonly (readonly [name: string, bytes: Uint8Array])[],
  seconds: number,
): Uint8Array {
  const all = parts.flatMap(([name, bytes]) => [
    Buffer.from(
      `${name.padEnd(16)}${String(seconds).padEnd(12)}${'0'.padEnd(6)}${'0'.padEnd(6)}${'100644'.padEnd(8)}${String(bytes.length).padEnd(10)}\`\n`,
    ),
    bytes,
    Buffer.from('\n'.repeat(bytes.length % 2)),
  ]);
  return Buffer.concat([Buffer.from('!<arch>\n'), ...all]);
}

/** What only some apps need, by what they say that they use. Without the part of GStreamer, the web view cannot record (`MediaRecorder`). */
const RECOMMENDED: Readonly<Record<string, About['allow']>> = {
  'libayatana-appindicator3-1': ['tray'],
  'avahi-daemon': ['network'],
  'gstreamer1.0-plugins-bad': ['camera', 'microphone', 'screen'],
  'gstreamer1.0-pipewire': ['camera', 'screen'],
};

/** All folders above these files, each before what is in it. */
function foldersOf(files: readonly Entry[]): Entry[] {
  const above = files.flatMap(({ name }) => {
    const names = name.split('/').slice(0, -1);
    return names.map((_, at) => `${names.slice(0, at + 1).join('/')}/`);
  });
  return [...new Set(above)].toSorted().map((name) => ({ name }));
}

const xml = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
/** One line: a new one would be the next field. */
const line = (text: string): string => text.replaceAll(/\s+/gu, ' ').trim();

/** A version with a tilde comes before the same one without. */
export const debVersion = (version: Version): string => version.replace('-', '~');

/** In a file for the menu a backslash has a meaning. */
const called = (text: string): string => line(text).replaceAll('\\', String.raw`\\`);
/** By what Linux calls each language. The one without a language is for all others. */
const forEach = (text: Localized): (readonly [place: string, text: string])[] =>
  typeof text === 'string'
    ? []
    : Object.entries(text).flatMap(([language, one]) =>
        forLinux(language).map((place) => [place, one] as const),
      );
const namesOf = (text: Localized): string[] => [
  `Name=${called(usualOf(text))}`,
  ...forEach(text).map(([place, one]) => `Name[${place}]=${called(one)}`),
];
/** `after`: what comes behind the entry itself, which are the entries in the menu of its icon. */
type Entries = Readonly<Record<'exec' | 'more' | 'after', readonly string[]>>;
const entryOf = (
  { id, name, names = {}, lang, program }: About,
  folder: string,
  { exec, more, after }: Entries,
): string =>
  [
    '[Desktop Entry]',
    'Type=Application',
    ...namesOf(withBase(name, names, lang)),
    `Exec="/${folder}/${program}" ${exec.join(' ')}`,
    `Icon=${id}`,
    'Terminal=false',
    // By this the bar of the system knows whose window it is
    `StartupWMClass=${program}`,
    ...more,
    '',
    ...after,
  ].join('\n');
const typesOf = (types: readonly string[]): string[] =>
  types.length === 0 ? [] : [`MimeType=${types.map((type) => `${type};`).join('')}`];
const desktopOf = (about: About, folder: string): string =>
  entryOf(about, folder, {
    exec: ['%F'],
    more: [
      'Categories=Utility;',
      ...typesOf(about.kinds.map(({ type }) => type)),
      ...(about.shortcuts.length === 0
        ? []
        : [`Actions=${about.shortcuts.map((_, at) => `page-${String(at)};`).join('')}`]),
    ],
    // What the menu of its icon has
    after: about.shortcuts.flatMap((shortcut, at) => [
      `[Desktop Action page-${String(at)}]`,
      ...namesOf(withBase(shortcut.name, shortcut.names ?? {}, about.lang)),
      // Within quotes a dollar has a meaning, and `%` has one everywhere
      `Exec="/${folder}/${about.program}" "--open=${shortcut.url.replaceAll('%', '%%').replaceAll('$', String.raw`\\$`)}"`,
      '',
    ]),
  });
/** One of its own, which no menu shows, so that the app is told that what comes is a link and no file. */
const linkDesktopOf = (about: About, folder: string): string =>
  entryOf(about, folder, {
    exec: ['--link', '%u'],
    more: [
      'NoDisplay=true',
      ...typesOf(about.links.map(({ scheme }) => `x-scheme-handler/${scheme}`)),
    ],
    after: [],
  });

/**
 * After the app is removed: takes away the links to it that people have put into their own folders (`host/src/app/command/unix.rs`). As that
 * person each time, so that nobody can lead an administrator elsewhere.
 */
const afterOf = (command: string, folder: string): string => `#!/bin/sh
set -e
if [ "$1" = remove ] || [ "$1" = purge ]; then
  getent passwd | while IFS=: read -r user _ number _ _ home _; do
    [ "$number" -eq 0 ] || [ "$number" -ge 1000 ] || continue
    link="$home/.local/bin/${command}"
    [ -L "$link" ] || continue
    runuser -u "$user" -- sh -c '[ "$(readlink "$1")" = "$2" ] && rm -f "$1"' sh "$link" "/${folder}/bin/${command}" || true
  done
fi
`;

function kindsOf({ name, names = {}, lang, kinds }: About): string {
  const text = withBase(name, names, lang);
  const comment = [
    `<comment>${xml(usualOf(text))}</comment>`,
    ...forEach(text).map(([place, one]) => `<comment xml:lang="${place}">${xml(one)}</comment>`),
  ].join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">
${kinds
  .map(
    ({ type, endings }) =>
      `<mime-type type="${xml(type)}">${comment}${endings.map((ending) => `<glob pattern="*.${xml(ending)}"/>`).join('')}</mime-type>`,
  )
  .join('\n')}
</mime-info>
`;
}

/** As a package has them: each from its root, which is in it, too. */
const inFront = (entries: readonly Entry[]): Entry[] =>
  [{ name: '' }, ...entries].map(({ name, ...rest }) => Object.assign(rest, { name: `./${name}` }));

export async function makeDeb({ about, home, maker, license, outdir }: Installer): Promise<string> {
  const { id, name, program, version, icon, kinds, links, allow, command, update } = about;
  const own = id.toLowerCase();
  const folder = `opt/${own}`;
  const arch = { x64: 'amd64', arm64: 'arm64' }[process.arch as string] ?? process.arch;
  const seconds = Math.floor(Date.now() / 1000);

  const programs = new Set<string>([program, helperOf(program)]);
  const found = await readdir(home, { recursive: true, withFileTypes: true });
  const paths = found
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  const laid = await Promise.all(
    paths.map(async (path): Promise<Entry> => {
      const inside = relative(home, path).split(sep).join('/');
      return {
        name: `${folder}/${inside}`,
        bytes: await readFile(path),
        runs: programs.has(inside) || inside.startsWith('bin/'),
      };
    }),
  );
  const pictures =
    icon === undefined
      ? new Map<number, Uint8Array>()
      : smallerOnes(await readFile(join(home, 'page', icon)), ICONS);
  const files: Entry[] = [
    ...laid,
    {
      name: `usr/share/applications/${id}.desktop`,
      bytes: Buffer.from(desktopOf(about, folder)),
    },
    ...(links.length === 0
      ? []
      : [
          {
            name: `usr/share/applications/${id}-link.desktop`,
            bytes: Buffer.from(linkDesktopOf(about, folder)),
          },
        ]),
    ...[...pictures].map(([size, bytes]) => ({
      name: `usr/share/icons/hicolor/${String(size)}x${String(size)}/apps/${id}.png`,
      bytes,
    })),
    ...(kinds.length === 0
      ? []
      : [{ name: `usr/share/mime/packages/${id}.xml`, bytes: Buffer.from(kindsOf(about)) }]),
    // Where Debian has the terms of every package
    ...(license === undefined
      ? []
      : [{ name: `usr/share/doc/${own}/copyright`, bytes: await readFile(usualOf(license)) }]),
  ];
  const size = files.reduce((sum, { bytes }) => sum + (bytes?.length ?? 0), 0);
  const recommended = [
    ...Object.entries(RECOMMENDED).flatMap(([other, uses]) =>
      uses.some((what) => allow.includes(what)) ? [other] : [],
    ),
    ...(update === undefined ? [] : ['pkexec | policykit-1']),
  ];
  const control = [
    `Package: ${own}`,
    `Version: ${debVersion(version)}`,
    `Architecture: ${arch}`,
    `Maintainer: ${line(maker)}`,
    `Installed-Size: ${String(Math.ceil(size / 1024))}`,
    // The window gets a newer version with `curl`, and asks for the password with `pkexec`
    `Depends: libwebkit2gtk-4.1-0, libgtk-3-0${update === undefined ? '' : ', curl, ca-certificates'}`,
    ...(recommended.length === 0 ? [] : [`Recommends: ${recommended.join(', ')}`]),
    'Section: utils',
    'Priority: optional',
    `Description: ${line(name)}`,
    '',
  ].join('\n');
  const sums = files.map(
    ({ name: path, bytes = new Uint8Array() }) =>
      `${createHash('md5').update(bytes).digest('hex')}  ${path}\n`,
  );
  const [controls, data] = await Promise.all([
    pressed(
      tarOf(
        inFront([
          { name: 'control', bytes: Buffer.from(control) },
          { name: 'md5sums', bytes: Buffer.from(sums.join('')) },
          ...(command === undefined
            ? []
            : [{ name: 'postrm', bytes: Buffer.from(afterOf(command, folder)), runs: true }]),
        ]),
        seconds,
      ),
    ),
    pressed(tarOf(inFront([...foldersOf(files), ...files]), seconds)),
  ]);
  const path = join(outdir, `${program}_${debVersion(version)}_${arch}.deb`);
  await writeFile(
    path,
    arOf(
      [
        ['debian-binary', Buffer.from('2.0\n')],
        ['control.tar.gz', controls],
        ['data.tar.gz', data],
      ],
      seconds,
    ),
  );
  return path;
}
