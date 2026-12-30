/**
 * A package for the Microsoft Store (MSIX), made with MakePri and MakeAppx of the Windows SDK. It has the app as it is, and says in
 * `AppxManifest.xml` what the installer of `setup.ts` writes into the registry: the Store writes nothing there. The Store signs it.
 * What the app does in another way once it came from there is in `host/src/app/store.rs`.
 * https://learn.microsoft.com/windows/apps/publish/publish-your-app/msix/app-package-requirements
 */
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { langIn } from '../../../core/src/app/manifestIn';
import { exists, MARK, clear } from '../../../core/src/folder';
import { readPng, writePng, type Picture } from '../../../core/src/picture/png';
import { shrink } from '../../../core/src/picture/shrink';
import { escaped } from '../../../core/src/plist';
import { ran } from '../../../core/src/ran';
import { ICON, helperOf } from '../about';
import { type About, aboutOf } from '../model/about';
import { type StoreSettings, tell } from '../model/options';
import { run } from '../run';
import { kitProgram } from '../signing/windows';

export type Wanted = {
  readonly about: About;
  readonly home: string;
  readonly outdir: string;
  readonly store: StoreSettings;
};

const MANIFEST = 'AppxManifest.xml';
/** The longest scheme that a package can have. An installer can have longer ones. */
const LONGEST_SCHEME = 39;
/** What Windows wants said of a page that uses these. For the others there is nothing to say. */
const DEVICES: Partial<Record<About['allow'][number], string>> = {
  bluetooth: 'bluetooth',
  camera: 'webcam',
  location: 'location',
  microphone: 'microphone',
};

/** Four numbers, the last one of the Store. */
export function storeVersion(version: string): string {
  const parts = /^(\d+)\.(\d+)\.(\d+)$/u.exec(version)?.slice(1).map(Number);
  if (parts === undefined || parts[0] === 0 || parts.some((part) => part > 65_535))
    throw new Error(
      `the Store does not take the version ${version}. It has to be one such as 1.2.3, from 1.0.0 on and without a word such as beta. Raise it in package.json, or make the app with --app-version`,
    );
  return `${parts.join('.')}.0`;
}

const extension = (category: string, program: string, inside: string): string =>
  `<uap5:Extension Category="windows.${category}" Executable="${program}.exe" EntryPoint="Windows.FullTrustApplication">${inside}</uap5:Extension>`;
/** As the window reads it (`host/src/app/launch.rs`). */
const words = (...all: string[]): string =>
  `Parameters="${escaped(all.join(' ')).replaceAll('"', '&quot;')}"`;

/** What the links of its notifications begin with, as in `host/src/notices/windows.rs`: FNV-1a of the id. */
export function noticeScheme(id: string): string {
  const hash = new TextEncoder()
    .encode(id)
    .reduce(
      (sum, byte) => BigInt.asUintN(64, (sum ^ BigInt(byte)) * 0x1_00_00_00_01_b3n),
      0xcb_f2_9c_e4_84_22_23_25n,
    );
  return `okeru-${hash.toString(16).padStart(16, '0')}`;
}
const protocol = (scheme: string, word: string): string =>
  `<uap3:Extension Category="windows.protocol"><uap3:Protocol Name="${scheme}" ${words(word, '"%1"')}/></uap3:Extension>`;

function extensionsOf({ id, name, program, kinds, links, command, allow }: About): string[] {
  const endings = new Set(
    kinds.flatMap((kind) => kind.endings).map((ending) => ending.toLowerCase()),
  );
  // Windows looks at what is behind the last dot
  const types = [...endings].filter((ending) => !ending.includes('.') && ending.length < 64);
  const schemes = links
    .map(({ scheme }) => scheme)
    .filter(({ length }) => length <= LONGEST_SCHEME);
  const file = types.map((type) => `<uap:FileType>.${escaped(type)}</uap:FileType>`).join('');
  return [
    ...(types.length === 0
      ? []
      : [
          `<uap:Extension Category="windows.fileTypeAssociation"><uap3:FileTypeAssociation Name="files" ${words('"%1"')}><uap:SupportedFileTypes>${file}</uap:SupportedFileTypes></uap3:FileTypeAssociation></uap:Extension>`,
        ]),
    ...schemes.map((scheme) => protocol(scheme, '--link')),
    ...(allow.includes('notifications') ? [protocol(noticeScheme(id), '--notice')] : []),
    ...(allow.includes('login')
      ? [
          extension(
            'startupTask',
            program,
            `<uap5:StartupTask TaskId="login" Enabled="false" DisplayName="${attribute(name)}"/>`,
          ),
        ]
      : []),
    ...(command === undefined
      ? []
      : [
          extension(
            'appExecutionAlias',
            program,
            `<uap5:AppExecutionAlias><uap5:ExecutionAlias Alias="${command}.exe"/></uap5:AppExecutionAlias>`,
          ),
        ]),
  ];
}
const attribute = (value: string): string =>
  escaped(value.replaceAll(/\s+/gu, ' ')).replaceAll('"', '&quot;');

export function manifestFor(
  about: About,
  store: StoreSettings,
  languages: readonly string[],
): string {
  const { program, version, allow } = about;
  const name = attribute(about.name.slice(0, 256));
  const extensions = extensionsOf(about);
  const devices = allow.flatMap((what) => DEVICES[what] ?? []);
  const kits = 'http://schemas.microsoft.com/appx/manifest';
  // 1809 is the oldest one that has all of this
  return `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="${kits}/foundation/windows10" xmlns:uap="${kits}/uap/windows10" xmlns:uap3="${kits}/uap/windows10/3" xmlns:uap5="${kits}/uap/windows10/5" xmlns:rescap="${kits}/foundation/windows10/restrictedcapabilities" IgnorableNamespaces="uap uap3 uap5 rescap">
<Identity Name="${store.name}" Publisher="${attribute(store.publisher)}" Version="${storeVersion(version)}" ProcessorArchitecture="x64"/>
<Properties><DisplayName>${name}</DisplayName><PublisherDisplayName>${attribute(store.publisherName)}</PublisherDisplayName><Logo>Assets\\StoreLogo.png</Logo></Properties>
<Dependencies><TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0"/></Dependencies>
<Resources>${languages.map((language) => `<Resource Language="${language}"/>`).join('')}</Resources>
<Applications><Application Id="App" Executable="${program}.exe" EntryPoint="Windows.FullTrustApplication">
<uap:VisualElements DisplayName="${name}" Description="${name}" BackgroundColor="transparent" Square150x150Logo="Assets\\Square150x150Logo.png" Square44x44Logo="Assets\\Square44x44Logo.png"/>
${extensions.length === 0 ? '' : `<Extensions>\n${extensions.join('\n')}\n</Extensions>\n`}</Application></Applications>
<Capabilities><rescap:Capability Name="runFullTrust"/>${devices.map((device) => `<DeviceCapability Name="${device}"/>`).join('')}</Capabilities>
</Package>
`;
}

/** In the middle of a clear square. It is never drawn larger than it is. */
export function placed(picture: Picture, size: number, inner: number): Picture {
  const width = Math.min(inner, picture.width, picture.height);
  const small = shrink(picture, width);
  const dots = new Uint8Array(size * size * 4);
  const from = Math.floor((size - width) / 2);
  Array.from({ length: width }).forEach((_, y) => {
    const line = small.dots.subarray(y * width * 4, (y + 1) * width * 4);
    dots.set(line, ((from + y) * size + from) * 4);
  });
  return { width: size, height: size, dots };
}
/** By the names that MakePri reads: how large the screen draws, or how large the picture is. `unplated`: without a square behind it. */
function picturesOf(icon: Picture): ReadonlyMap<string, Picture> {
  const scaled = (name: string, size: number, inner: number): [string, Picture][] =>
    [1, 2].map((scale) => [
      `${name}.scale-${String(scale)}00.png`,
      placed(icon, size * scale, inner * scale),
    ]);
  const own = [16, 24, 32, 48, 256].flatMap((size): [string, Picture][] => {
    const picture = placed(icon, size, size);
    return ['', '_altform-unplated', '_altform-lightunplated'].map((form) => [
      `Square44x44Logo.targetsize-${String(size)}${form}.png`,
      picture,
    ]);
  });
  return new Map([
    ...scaled('StoreLogo', 50, 50),
    ...scaled('Square44x44Logo', 44, 44),
    // A tile, which has room around the picture
    ...scaled('Square150x150Logo', 150, 100),
    ...own,
  ]);
}

/** Only the pictures: a folder of the page may be called like a language, and is then left out for all others. */
const INDEX = (language: string): string => `<?xml version="1.0" encoding="utf-8"?>
<resources targetOsVersion="10.0.0" majorVersion="1"><index root="\\" startIndexAt="\\Assets">
<default><qualifier name="Language" value="${language}"/><qualifier name="Contrast" value="standard"/><qualifier name="Scale" value="200"/><qualifier name="HomeRegion" value="001"/><qualifier name="TargetSize" value="256"/><qualifier name="LayoutDirection" value="LTR"/><qualifier name="DXFeatureLevel" value="DX9"/><qualifier name="Configuration" value=""/><qualifier name="AlternateForm" value=""/></default>
<indexer-config type="folder" foldernameAsQualifier="true" filenameAsQualifier="true" qualifierDelimiter="."/>
</index></resources>
`;

async function kit(program: string): Promise<string> {
  const found = await kitProgram(program);
  if (found === undefined)
    throw new Error(
      `a package for the Store is made with ${program} of the Windows SDK, which is not here: https://developer.microsoft.com/windows/downloads/windows-sdk`,
    );
  return found;
}

/** Says what the app has with an installer and not from the Store. */
function tellOf({ kinds, links, fileMenu }: About): void {
  const long = [
    ...kinds.flatMap(({ endings }) => endings.filter((ending) => ending.includes('.'))),
    ...links.map(({ scheme }) => scheme).filter(({ length }) => length > LONGEST_SCHEME),
  ];
  if (long.length > 0)
    tell(`a package for the Store cannot have these, so they are left out: ${long.join(', ')}`);
  if (fileMenu.length > 0)
    tell('an app from the Store has no entries in the menu of a file, so `fileMenu` is left out');
}

/** Lays all that is in the package into an empty folder. */
async function lay(folder: string, { about, home, store }: Wanted): Promise<void> {
  const { icon, program: before } = about;
  if (icon === undefined)
    throw new Error('an app for the Store needs an icon. Give the manifest one, or say --icon');
  // The Store takes no other letters in the names of programs
  const program = /^[\dA-Za-z-]+$/u.test(before) ? before : 'app';
  // The Store brings the newer versions
  const { update: _update, fileMenu: _fileMenu, ...rest } = about;
  const own = aboutOf({ ...rest, program });
  const { languages = [(await langIn(join(home, 'page'))) ?? 'en-us'] } = store;
  const text = manifestFor(own, store, languages);
  const makepri = await kit('makepri');
  const has = await exists(join(home, ICON));
  await mkdir(join(folder, 'Assets'), { recursive: true });
  await Promise.all([
    cp(join(home, 'page'), join(folder, 'page'), { recursive: true }),
    ...['page.js', 'NOTICES.txt', ...(has ? [ICON] : [])].map((file) =>
      cp(join(home, file), join(folder, file)),
    ),
    cp(join(home, `${before}.exe`), join(folder, `${program}.exe`)),
    ...(about.helper === undefined
      ? []
      : [cp(join(home, `${helperOf(before)}.exe`), join(folder, `${helperOf(program)}.exe`))]),
    writeFile(join(folder, MARK), JSON.stringify(own)),
    writeFile(join(folder, MANIFEST), text),
    ...[...picturesOf(readPng(await readFile(join(home, 'page', icon))))].map(([name, picture]) =>
      writeFile(join(folder, 'Assets', name), writePng(picture)),
    ),
  ]);
  const index = join(folder, 'index.xml');
  await writeFile(index, INDEX(languages[0] ?? 'en-us'));
  const from = ['/pr', folder, '/cf', index, '/mn', join(folder, MANIFEST)];
  await run(makepri, 'new', ...from, '/of', join(folder, 'resources.pri'), '/o');
  await rm(index);
}

function onlyOnWindows(): void {
  if (process.platform !== 'win32')
    throw new Error('the Microsoft Store has apps for Windows. Make its package on Windows');
}

/** Gives the path of the package. */
export async function makeForStore(wanted: Wanted): Promise<string> {
  onlyOnWindows();
  const { about, outdir } = wanted;
  const folder = await mkdtemp(join(tmpdir(), 'okeru-store-'));
  try {
    const makeappx = await kit('makeappx');
    await lay(folder, wanted);
    tellOf(about);
    const path = join(outdir, `${about.program}-${about.version}.msix`);
    await run(makeappx, 'pack', '/o', '/h', 'SHA256', '/d', folder, '/p', path);
    return path;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** One that is there already is taken away first, but not what it stored. */
const REGISTER = `$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$own = Get-AppxPackage -Name $env:OKERU_NAME
if ($null -ne $own -and -not $own.IsDevelopmentMode) { [Console]::Error.WriteLine('OKERU_INSTALLED'); exit 1 }
if ($null -ne $own) { $own | Remove-AppxPackage -PreserveApplicationData }
Add-AppxPackage -Register $env:OKERU_MANIFEST
`;

/** Lays the package into a folder, and has Windows open the app from there as if it came from the Store. Gives that folder. */
export async function tryForStore(wanted: Wanted): Promise<string> {
  onlyOnWindows();
  const { about, outdir, store } = wanted;
  const folder = resolve(outdir, 'store-try');
  await clear(folder, folder);
  await lay(folder, wanted);
  tellOf(about);
  const { code, error } = await ran(
    'powershell',
    ['-NoProfile', '-NonInteractive', '-Command', REGISTER],
    { env: { OKERU_NAME: store.name, OKERU_MANIFEST: join(folder, MANIFEST) } },
  );
  if (code === 0) return folder;
  if (error.includes('OKERU_INSTALLED'))
    throw new Error(`${about.name} is installed from the Store. Remove it first`);
  // ERROR_INSTALL_POLICY_FAILURE and what it says without the mode
  if (/0x80073CFF|0x80073D2C/iu.test(error))
    throw new Error(
      'Windows opens an app from a folder only in Developer Mode. Turn it on in the settings of Windows, under "For developers"',
    );
  throw new Error(`Windows did not take the app:\n${error}`);
}
