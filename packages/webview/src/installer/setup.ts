/**
 * An installer for Windows, made with NSIS (https://nsis.sourceforge.io), which has to be there. It installs for the person who opens
 * it, so Windows asks for no administrator, unless that person may choose and wants it for everyone.
 */
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { withBase } from '../../../core/src/app/languages';
import type { Localized } from '../../../core/src/languages';
import { usualOf } from '../../../core/src/model/localized';
import { readPng, writeIco, type Picture } from '../../../core/src/picture/png';
import { ICON, helperOf } from '../about';
import { scriptsOf } from '../command';
import { numbersOf } from '../exe';
import type { Installer } from '../model/about';
import { smallerOnes } from '../pictures';
import { run } from '../run';
import { signerOf } from '../signing/command';
import script from './setup.nsi' with { type: 'text' };
import { quoted, textsFor } from './setupTexts';

/** NSIS knows by it that a file is UTF-8. */
const MARK = '\u{FEFF}';
const macro = (what: string, lines: readonly string[]): string =>
  [`!macro ${what}`, ...lines, '!macroend'].join('\n');

const openWith = (ending: string): string =>
  quoted(`Software\\Classes\\.${ending}\\OpenWithProgids`);

export type Script = Pick<Installer, 'about' | 'maker' | 'choices' | 'welcome'> & {
  readonly home: string;
  /** Files as NSIS wants them. */
  readonly icon?: string | undefined;
  readonly license?: Localized | undefined;
  readonly picture?: string | undefined;
  /** Where the installer is written. */
  readonly path: string;
  /** Programs and files that sign the program that removes the app: NSIS makes it, and only then can it be signed. */
  readonly signer?: readonly string[] | undefined;
};
export function scriptFor(options: Script): string {
  const { about, home, maker, choices, welcome, icon, license, picture, path, signer } = options;
  const { id, program, version, kinds, links, shortcuts, fileMenu } = about;
  const { languages, texts } = textsFor(options);
  const scripts = about.command === undefined ? [] : Object.keys(scriptsOf(about.command, 'win32'));
  const pictures = about.icon === undefined ? [] : [ICON];
  const helper = `${helperOf(program)}.exe`;
  const helpers = about.helper === undefined ? [] : [helper];
  const files = [`${program}.exe`, 'page.js', 'NOTICES.txt', 'okeru.json', ...pictures, ...helpers];
  const endings = [...new Set(kinds.flatMap((kind) => kind.endings))];
  const text = {
    NAME: usualOf(withBase(about.name, about.names ?? {}, about.lang)),
    ID: id,
    VERSION: version,
    NUMBERS: numbersOf(version).join('.'),
    MAKER: maker,
    PROGRAM: `${program}.exe`,
    // Also where the app has none any more: the version before may have had one
    HELPER: helper,
    OUT: path,
    ICON: icon,
    PICTURE: picture,
  };
  return [
    ...Object.entries(text).flatMap(([what, value]) =>
      value === undefined ? [] : [`!define ${what} ${quoted(value)}`],
    ),
    ...(welcome === undefined ? [] : ['!define WELCOME']),
    ...(license === undefined ? [] : ['!define LICENSE']),
    ...(choices ? ['!define CHOICES'] : []),
    ...(signer === undefined
      ? []
      : [
          // A dollar is only a dollar here
          `!uninstfinalize "${[...signer, '%1'].map((part) => String.raw`$\"${part}$\"`).join(' ')}" = 0`,
        ]),
    macro('LANGUAGES', languages),
    macro('TEXTS', texts),
    macro('PUT_FILES', [
      ...files.map((file) => `File ${quoted(join(home, file))}`),
      `File /r ${quoted(join(home, 'page'))}`,
      ...(scripts.length === 0
        ? []
        : [
            String.raw`SetOutPath "$INSTDIR\bin"`,
            ...scripts.map((file) => `File ${quoted(join(home, 'bin', file))}`),
            'SetOutPath $INSTDIR',
          ]),
    ]),
    macro('REMOVE_FILES', [
      ...files.map((file) => `Delete "$INSTDIR\\${quoted(file).slice(1)}`),
      ...scripts.map((file) => `Delete "$INSTDIR\\bin\\${file}"`),
      String.raw`RMDir "$INSTDIR\bin"`,
    ]),
    // The app takes itself out of the Path: a text there may be longer than NSIS can read, and would be cut off.
    // And Windows knows the menu in the taskbar, which also has the files that were opened last, only by the program that has made it
    macro(
      'FORGET',
      scripts.length + shortcuts.length + kinds.length === 0
        ? []
        : [String.raw`ExecWait '"$INSTDIR\${PROGRAM}" --forget'`],
    ),
    macro(
      'ADD_KINDS',
      endings.map((ending) => `WriteRegStr SHCTX ${openWith(ending)} ${quoted(id)} ""`),
    ),
    // The number is what `host/src/app/launch.rs` reads
    macro(
      'ADD_FILE_MENU',
      fileMenu.flatMap(({ files: ofWhich }, at) =>
        [...new Set(ofWhich)].flatMap((ending) => {
          const key = `SHCTX "\${FILE_MENU}\\${quoted(`.${ending}`).slice(1, -1)}\\shell\\\${ID}.${String(at)}`;
          return [
            `WriteRegStr ${key}" MUIVerb "$(menu${String(at)})"`,
            `WriteRegStr ${key}" Icon "$INSTDIR\\\${PROGRAM},0"`,
            `WriteRegStr ${key}\\command" "" '"$INSTDIR\\\${PROGRAM}" "--file-menu=${String(at)}" "%1"'`,
          ];
        }),
      ),
    ),
    macro(
      'REMOVE_KINDS',
      endings.map((ending) => `DeleteRegValue SHCTX ${openWith(ending)} ${quoted(id)}`),
    ),
    macro(
      'ADD_LINKS',
      links.map(({ scheme }) => `!insertmacro ADD_LINK ${quoted(scheme)}`),
    ),
    script,
  ].join('\n');
}

/** Pictures in an installer have no clear parts, so those are white. */
export function writeBmp({ width, height, dots }: Picture): Uint8Array {
  const line = Math.ceil((width * 3) / 4) * 4;
  const file = Buffer.alloc(54 + line * height);
  file.write('BM', 'latin1');
  file.writeUInt32LE(file.length, 2);
  file.writeUInt32LE(54, 10);
  file.writeUInt32LE(40, 14);
  file.writeInt32LE(width, 18);
  file.writeInt32LE(height, 22);
  file.writeUInt16LE(1, 26);
  file.writeUInt16LE(24, 28);
  Array.from({ length: height }).forEach((_, y) => {
    // The last line comes first, and blue comes before red
    const to = 54 + line * (height - 1 - y);
    Array.from({ length: width }).forEach((__, x) => {
      const from = (y * width + x) * 4;
      const alpha = (dots[from + 3] ?? 0) / 255;
      const over = (at: number): number =>
        Math.round((dots[from + at] ?? 0) * alpha + 255 * (1 - alpha));
      file.set([over(2), over(1), over(0)], to + x * 3);
    });
  });
  return file;
}

/** NSIS does not put itself where programs are found. */
async function makensis(): Promise<string> {
  const from = [process.env['ProgramFiles(x86)'], process.env['ProgramFiles']];
  const paths = from.flatMap((folder) =>
    folder === undefined ? [] : [join(folder, 'NSIS', 'makensis.exe')],
  );
  const found = await Promise.all(
    paths.map((path) =>
      stat(path).then(
        () => true,
        () => false,
      ),
    ),
  );
  return paths.find((_, at) => found[at] === true) ?? 'makensis';
}

/** Writes what NSIS wants in a form of its own into `folder`, and gives the paths. */
async function partsIn(
  folder: string,
  { about: { icon }, home, license, picture }: Installer,
): Promise<Pick<Script, 'icon' | 'license' | 'picture'>> {
  const write = async (name: string, bytes: Uint8Array | string): Promise<string> => {
    const path = join(folder, name);
    await writeFile(path, bytes);
    return path;
  };
  const largest = icon === undefined ? undefined : await readFile(join(home, 'page', icon));
  const [drawn] = largest === undefined ? [] : smallerOnes(largest, [256]);
  // Without the mark, NSIS takes a text for one of the old character sets
  const terms = async (name: string, path: string): Promise<string> => {
    const text = await readFile(path, 'utf8');
    return write(name, `${MARK}${text.replace(MARK, '')}`);
  };
  const localized = Object.entries(typeof license === 'object' ? license : {}).map(
    async ([language, path]) => [language, await terms(`license.${language}.txt`, path)] as const,
  );
  return {
    ...(drawn === undefined || drawn[0] > 256
      ? {}
      : { icon: await write('icon.ico', writeIco(drawn[1], drawn[0] % 256)) }),
    ...(license === undefined
      ? {}
      : {
          license:
            typeof license === 'string'
              ? await terms('license.txt', license)
              : Object.fromEntries(await Promise.all(localized)),
        }),
    ...(picture === undefined
      ? {}
      : { picture: await write('picture.bmp', writeBmp(readPng(await readFile(picture)))) }),
  };
}

/** `sign`: the command that signs `{file}`. */
export async function makeSetup(installer: Installer, sign?: readonly string[]): Promise<string> {
  const { about, home, outdir } = installer;
  const folder = await mkdtemp(join(tmpdir(), 'okeru-setup-'));
  try {
    const path = join(outdir, `${about.program}-${about.version}-setup.exe`);
    const helper = join(folder, 'sign.mjs');
    if (sign !== undefined) await writeFile(helper, signerOf(sign));
    const text = scriptFor({
      ...installer,
      signer: sign === undefined ? undefined : [process.execPath, helper],
      home: resolve(home),
      path: resolve(path),
      ...(await partsIn(folder, installer)),
    });
    const file = join(folder, 'setup.nsi');
    await writeFile(file, `${MARK}${text}`);
    try {
      await run(await makensis(), file);
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
        throw new Error(
          'an installer for Windows is made with NSIS, which is not here: winget install NSIS.NSIS',
          { cause: error },
        );
      throw error;
    }
    return path;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
