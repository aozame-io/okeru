/**
 * An installer for Windows, made with NSIS (https://nsis.sourceforge.io), which has to be there. It installs for the person who opens
 * it, so Windows asks for no administrator.
 */
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { writeIco } from '../../../pwa/src/png';
import { ICON, type About } from '../about';
import { numbersOf } from '../exe';
import { smallerOnes } from '../pictures';
import { run } from '../run';
import type { Installer } from './deb';

const quoted = (text: string): string =>
  `"${text
    .replaceAll('$', '$$$$')
    .replaceAll('"', String.raw`$\"`)
    .replaceAll(/\s+/gu, ' ')}"`;
/** With something of NSIS itself in front, such as `$INSTDIR`. */
const after = (own: string, text: string): string => `"${own}${quoted(text).slice(1)}`;

export function scriptFor(
  about: About,
  { home, maker, icon, path }: { home: string; maker: string; icon?: string; path: string },
): string {
  const { id, name, program, version, kinds } = about;
  const exe = `${program}.exe`;
  const uninstall = quoted(`Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${id}`);
  const own = quoted(`Software\\Classes\\${id}`);
  const endings = [...new Set(kinds.flatMap((kind) => kind.endings))];
  const openWith = (ending: string): string =>
    quoted(`Software\\Classes\\.${ending}\\OpenWithProgids`);
  const pictures = about.icon === undefined ? [] : [ICON];
  const others = ['page.js', 'NOTICES.txt', 'okeru.json', ...pictures];
  const link = after('$SMPROGRAMS\\', `${name.replaceAll(/[\\/:*?"<>|]/gu, '-')}.lnk`);
  // Windows is told that the kinds of files have changed
  const tell = `System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'`;
  const isFree = (label: string): string => `
  IfFileExists ${after('$INSTDIR\\', exe)} 0 ${label}
  ClearErrors
  Delete ${after('$INSTDIR\\', exe)}
  IfErrors 0 ${label}
    MessageBox MB_OK|MB_ICONSTOP "$(isOpen)" /SD IDOK
    SetErrorLevel 2
    Quit
  ${label}:`;
  const shown =
    icon === undefined
      ? ''
      : `!define MUI_ICON ${quoted(icon)}\n!define MUI_UNICON ${quoted(icon)}`;
  return `Unicode true
ManifestDPIAware true
!include MUI2.nsh
Name ${quoted(name.replaceAll('&', '&&'))} ${quoted(name)}
OutFile ${quoted(path)}
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "${numbersOf(version).join('.')}"
VIAddVersionKey ProductName ${quoted(name)}
VIAddVersionKey ProductVersion ${quoted(version)}
VIAddVersionKey FileVersion ${quoted(version)}
VIAddVersionKey FileDescription ${quoted(name)}
VIAddVersionKey CompanyName ${quoted(maker)}
VIAddVersionKey LegalCopyright ${quoted(maker)}
${shown}
!define MUI_FINISHPAGE_RUN ${after('$INSTDIR\\', exe)}
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE English
!insertmacro MUI_LANGUAGE Japanese
!insertmacro MUI_LANGUAGE SimpChinese
LangString isOpen \${LANG_ENGLISH} "The app is open. Close it, and try again."
LangString isOpen \${LANG_JAPANESE} "アプリが開いています。閉じてから、もう一度お試しください。"
LangString isOpen \${LANG_SIMPCHINESE} "应用正在运行。请先关闭，然后重试。"

Function .onInit
  ; Always the same place: a new version takes the place of the old one
  StrCpy $INSTDIR ${after('$LOCALAPPDATA\\Programs\\', id)}
FunctionEnd

Section
${isFree('free')}
  RMDir /r "$INSTDIR\\page"
  SetOutPath $INSTDIR
  File ${[exe, ...others].map((file) => quoted(join(home, file))).join('\n  File ')}
  File /r ${quoted(join(home, 'page'))}
  WriteUninstaller "$INSTDIR\\uninstall.exe"
  CreateShortcut ${link} ${after('$INSTDIR\\', exe)}
  WriteRegStr HKCU ${uninstall} DisplayName ${quoted(name)}
  WriteRegStr HKCU ${uninstall} DisplayVersion ${quoted(version)}
  WriteRegStr HKCU ${uninstall} Publisher ${quoted(maker)}
  WriteRegStr HKCU ${uninstall} DisplayIcon ${after('$INSTDIR\\', exe)}
  WriteRegStr HKCU ${uninstall} InstallLocation $INSTDIR
  WriteRegStr HKCU ${uninstall} UninstallString '"$INSTDIR\\uninstall.exe"'
  WriteRegStr HKCU ${uninstall} QuietUninstallString '"$INSTDIR\\uninstall.exe" /S'
  WriteRegDWORD HKCU ${uninstall} NoModify 1
  WriteRegDWORD HKCU ${uninstall} NoRepair 1
  SectionGetSize 0 $0
  WriteRegDWORD HKCU ${uninstall} EstimatedSize $0
  ; Offered for the files, and nothing is taken away from another app
  WriteRegStr HKCU ${own} "" ${quoted(name)}
  WriteRegStr HKCU ${own.slice(0, -1)}\\DefaultIcon" "" ${after('$INSTDIR\\', `${exe},0`)}
  WriteRegStr HKCU ${own.slice(0, -1)}\\shell\\open\\command" "" '"$INSTDIR\\${exe}" "%1"'
${endings.map((ending) => `  WriteRegStr HKCU ${openWith(ending)} ${quoted(id)} ""`).join('\n')}
  ${tell}
SectionEnd

Section Uninstall
${isFree('un_free')}
  ; Only what was put there. What the app stored is elsewhere, and stays
  RMDir /r "$INSTDIR\\page"
  Delete ${others.map((file) => after('$INSTDIR\\', file)).join('\n  Delete ')}
  Delete "$INSTDIR\\uninstall.exe"
  RMDir $INSTDIR
  Delete ${link}
${endings.map((ending) => `  DeleteRegValue HKCU ${openWith(ending)} ${quoted(id)}`).join('\n')}
  DeleteRegKey HKCU ${own}
  DeleteRegKey HKCU ${uninstall}
  ${tell}
SectionEnd
`;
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

export async function makeSetup({ about, home, maker, outdir }: Installer): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'okeru-setup-'));
  try {
    const { program, version, icon } = about;
    const path = join(outdir, `${program}-${version}-setup.exe`);
    const pictures =
      icon === undefined ? [] : [...smallerOnes(await readFile(join(home, 'page', icon)), [256])];
    const drawn = pictures
      .filter(([size]) => size <= 256)
      .map(([size, bytes]) => writeIco(bytes, size % 256));
    const [ico] = drawn;
    const icoPath = join(folder, 'icon.ico');
    if (ico !== undefined) await writeFile(icoPath, ico);
    const script = join(folder, 'setup.nsi');
    const text = scriptFor(about, {
      home: resolve(home),
      maker,
      path: resolve(path),
      ...(ico === undefined ? {} : { icon: icoPath }),
    });
    // NSIS knows by the mark in front that it is UTF-8
    await writeFile(script, `\u{FEFF}${text}`);
    try {
      await run(await makensis(), script);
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
