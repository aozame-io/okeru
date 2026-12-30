/**
 * Makes an installer, installs the app with it, opens a file with the app that is installed, and removes it again. It changes the
 * computer that it runs on, so it is for the CI: `mise run test:window -- install`.
 */
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import { writePng } from '../../core/src/picture/png';
import { chosenOnMac, chosenOnWindows, ENDING } from './with/fileMenu';
import { jumpLists } from './with/frame';
import { ends, found, ID, make, type Made } from './with/made';
import { hasNoCommand, opensFromOutside, SERVICES } from './with/openCommand';
import { LINK } from './with/openLink';
import { signedOnMac, signedOnWindows } from './with/signing';
import { fromStore } from './with/store';

const problems: string[] = [];
const check = (what: string, isRight: boolean): void => {
  console.error(`okeru-webview: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push(what);
};
async function exists(path: string): Promise<boolean> {
  try {
    await Bun.file(path).stat();
    return true;
  } catch {
    return false;
  }
}

/** Opens a file with the app, and gives back what closes it. */
async function opensFile({ folder, openAt }: Made, program: string): Promise<() => Promise<void>> {
  const file = join(folder, `memo${ENDING}`);
  await Bun.write(file, 'first');
  const app = openAt(program, file);
  await found(file, (said): said is object => 'times' in said);
  return async () => {
    await Bun.write(file, 'close');
    check('the app that is installed opens a file, and ends', await ends(app));
  };
}

async function onLinux(made: Made, installer: string): Promise<void> {
  const root = process.getuid?.() === 0 ? [] : ['sudo'];
  await Bun.$`${[...root, 'apt-get']} install -y ${installer}`.quiet();
  const file = join(made.folder, `empty${ENDING}`);
  await Bun.write(file, 'x');
  // As the file managers ask. `xdg-mime query filetype` may look only at what is in the file
  const said = await Bun.$`gio info --attributes=standard::content-type ${file}`.text();
  const [, type = ''] = /content-type: (\S+)/u.exec(said) ?? [];
  check(`the system knows the kind of file: ${type}`, type === 'application/x-okeru-sample');
  const entry = `${ID}.desktop`;
  const first = await Bun.$`xdg-mime query default ${type}`.text();
  check(`the app is offered for it: ${first.trim()}`, first.trim() === entry);
  await Bun.$`desktop-file-validate /usr/share/applications/${entry}`;
  const read = `from gi.repository import Gio; app = Gio.DesktopAppInfo.new('${entry}'); print(*[app.get_action_name(one) for one in app.list_actions()])`;
  const python = process.env['PYTHON'] ?? '/usr/bin/python3';
  const actions = await Bun.$`${python} -c ${read}`.text();
  check(`its icon has a menu: ${actions.trim()}`, actions.trim() === 'Another window');
  const close = await opensFile(made, `/opt/${ID}/notes`);
  await close();
  await Bun.$`desktop-file-validate /usr/share/applications/${ID}-link.desktop`;
  await opensFromOutside(made, check, `/opt/${ID}/notes`, ['gio', 'open', LINK]);
  await Bun.$`${[...root, 'apt-get']} remove -y ${ID}`.quiet();
  check('nothing is left of it', !(await exists(`/opt/${ID}`)));
  await hasNoCommand(made, check);
}

/** What the maker of an app can add to an installer. */
async function extras({ folder }: Made, width: number, height: number): Promise<string[]> {
  const dots = new Uint8Array(width * height * 4).fill(200);
  await Promise.all([
    Bun.write(join(folder, 'terms.txt'), '使用許諾 terms'),
    Bun.write(join(folder, 'welcome.txt'), 'ようこそ\nwelcome'),
    Bun.write(join(folder, 'picture.png'), writePng({ width, height, dots })),
  ]);
  const files = ['--license', 'terms.txt', '--welcome', 'welcome.txt', '--picture', 'picture.png'];
  return ['--maker', 'Example', ...files];
}

/** A disk with a picture, and how Finder shows it. Then an installer that asks for whom the app is. */
async function madeForMac(made: Made): Promise<void> {
  const more = await extras(made, 640, 400);
  const disk = await made.cli('installer', 'app', '--out', 'pretty', ...more);
  await Bun.$`hdiutil attach -noautoopen ${disk}`.quiet();
  // Finder has words of its own, and `down` is one of them
  const script = `tell application "Finder"
    tell disk "Sample"
      open
      delay 1
      set place to position of item "Sample.app" of container window
      set iconSize to icon size of icon view options of container window
      close
      return ((item 1 of place) as text) & " " & ((item 2 of place) as text) & " " & (iconSize as text)
    end tell
  end tell`;
  const shown = await Bun.$`osascript -e ${script}`.text();
  check(`Finder shows it as it was arranged: ${shown.trim()}`, shown.trim() === '173 144 112');
  // It gives no answer about the picture, but what it wrote down has the name of it
  const written = Buffer.from(await Bun.file('/Volumes/Sample/.DS_Store').arrayBuffer());
  check('Finder shows the picture', written.includes('picture.png'));
  check('the terms are on the disk', await exists('/Volumes/Sample/terms.txt'));
  await Bun.$`hdiutil detach -force /Volumes/Sample`.quiet();

  const asks = await made.cli('installer', 'app', '--out', 'asks', '--choices', ...more);
  const inside = join(made.folder, 'inside');
  await Bun.$`pkgutil --expand ${asks} ${inside}`.quiet();
  const texts = await Array.fromAsync(new Bun.Glob('**/*.{txt,png}').scan(inside));
  check(`it has its texts and its picture: ${texts.join(' ')}`, texts.length === 5);
  const places = [
    { target: 'CurrentUserHomeDirectory', by: [], app: join(homedir(), 'Applications/Sample.app') },
    { target: '/', by: ['sudo'], app: '/Applications/Sample.app' },
  ];
  await places.reduce(async (before, { target, by, app }) => {
    await before;
    await Bun.$`${[...by, 'installer', '-pkg', asks, '-target', target]}`.quiet();
    check(`it installs into ${target}`, await exists(app));
    await Bun.$`codesign --verify --deep --strict ${app}`;
    const close = await opensFile(made, join(app, 'Contents/MacOS/sample'));
    await close();
    await Bun.$`${[...by, 'rm', '-rf', app]}`;
  }, Promise.resolve());
}

/** Nothing for Intel is in it, and an app for Intel is not made. */
async function madeForApple(made: Made): Promise<void> {
  const program = join(made.folder, 'app/Sample.app/Contents/MacOS/sample');
  const archs = await Bun.$`lipo -archs ${program}`.text();
  check(`it is only for Apple silicon: ${archs.trim()}`, archs.trim() === 'arm64');
}

async function onMac(made: Made, installer: string): Promise<void> {
  const disk = join(made.folder, 'disk');
  await Bun.$`hdiutil attach -nobrowse -readonly -mountpoint ${disk} ${installer}`.quiet();
  // As the person drags it. A Mac opens no link with an app that lies among what is temporary, as all else of this test does
  const into = join(homedir(), 'Applications/Installed.app');
  try {
    check('the folder to drag it to is there', await exists(join(disk, 'Applications')));
    await Bun.$`mkdir -p ${dirname(into)} && cp -R ${join(disk, 'Sample.app')} ${into}`;
  } finally {
    await Bun.$`hdiutil detach -force ${disk}`.quiet();
  }
  await Bun.$`codesign --verify --deep --strict ${into}`;
  const close = await opensFile(made, join(into, 'Contents/MacOS/sample'));
  await close();
  await Bun.$`${SERVICES} -f ${into}`;
  await opensFromOutside(made, check, join(into, 'Contents/MacOS/sample'), ['open', LINK]);
  await chosenOnMac(made, into, check);
  await Bun.$`${SERVICES} -u ${into} && rm -r ${into}`;
  await madeForMac(made);
  await madeForApple(made);
  await signedOnMac(made, check, async (program) => {
    await (
      await opensFile(made, program)
    )();
  });
}

const shell = async (script: string, program = 'pwsh'): Promise<string> => {
  const said = await Bun.$`${program} -NoProfile -Command ${script}`.text();
  return said.trim();
};
async function onWindows(made: Made, installer: string): Promise<void> {
  const about = await shell(
    `$i=(Get-Item '${made.program}').VersionInfo; "$($i.ProductName) $($i.ProductVersion) $($i.FileMajorPart).$($i.FileMinorPart).$($i.FileBuildPart)"`,
  );
  check(`the program says what it is: ${about}`, about === 'Sample 1.2.3 1.2.3');
  const icon = await shell(
    `Add-Type -MemberDefinition '[DllImport("shell32.dll", CharSet=CharSet.Unicode)] public static extern int ExtractIconEx(string f, int i, IntPtr[] l, IntPtr[] s, int n);' -Name S -Namespace W; [W.S]::ExtractIconEx('${made.program}', -1, $null, $null, 0)`,
  );
  check(`the program has an icon: ${icon}`, icon === '1');
  // Nobody trusts this one, but Windows puts it only into a program that is whole
  const signer = await shell(
    `Import-Module Microsoft.PowerShell.Security; Copy-Item '${made.program}' '${made.folder}\\signed.exe'; $c=New-SelfSignedCertificate -Type CodeSigningCert -Subject CN=okeru-sample -CertStoreLocation Cert:\\CurrentUser\\My; (Set-AuthenticodeSignature '${made.folder}\\signed.exe' $c).SignerCertificate.Subject; Remove-Item $c.PSPath`,
  );
  check(`the program can be signed: ${signer}`, signer === 'CN=okeru-sample');

  const install = async (): Promise<number> => {
    const { exitCode } = await Bun.$`${installer} /S`.nothrow().quiet();
    return exitCode;
  };
  check('it installs', (await install()) === 0);
  const place = join(await shell('$env:LOCALAPPDATA'), 'Programs', ID);
  const program = join(place, 'notes.exe');
  const classes = `HKCU:\\Software\\Classes`;
  const command = await shell(`(Get-Item '${classes}\\${ID}\\shell\\open\\command').GetValue('')`);
  check(`files are opened with it: ${command}`, command === `"${program}" "%1"`);
  const offered = `(Get-Item '${classes}\\${ENDING}\\OpenWithProgids').GetValueNames() -join ','`;
  check('the app is offered for its files', (await shell(offered)) === ID);
  const listed = `Test-Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${ID}'`;
  check('it is in the list of apps', (await shell(listed)) === 'True');
  const link = `Test-Path ([Environment]::GetFolderPath('Programs') + '\\Sample.lnk')`;
  check('it is in the start menu', (await shell(link)) === 'True');

  // The app writes its own when it is opened
  const lists = await jumpLists();
  const isGone = await chosenOnWindows(made, shell, check);
  const close = await opensFile(made, program);
  const withOwn = await jumpLists();
  check(`its icon has a menu: ${String(lists)}, ${String(withOwn)}`, withOwn === lists + 1);
  check('nothing is replaced while it is open', (await install()) === 2);
  await close();
  check('it installs again over itself', (await install()) === 0);
  await opensFromOutside(made, check, program, [
    'powershell',
    '-NoProfile',
    '-Command',
    `Start-Process '${LINK}'`,
  ]);
  // One that another app has taken since is not of this one any more
  const taken = `${classes}\\okerusample2`;
  await shell(
    `New-Item '${taken}\\shell\\open\\command' -Force -Value 'other.exe'; New-ItemProperty '${classes}\\${ID}\\Links' okerusample2 -Value ''`,
  );
  // `_?` lets it wait until it is done, and then it cannot remove itself
  await Bun.$`${join(place, 'uninstall.exe')} /S _?=${place}`.quiet();
  check('the program is gone', !(await exists(program)) && !(await exists(join(place, 'page'))));
  await hasNoCommand(made, check);
  check('it is gone from the list of apps', (await shell(listed)) === 'False');
  check('it is gone from the start menu', (await shell(link)) === 'False');
  await isGone();
  check('the menu of its icon is gone', (await jumpLists()) === lists);
  check('it is gone from its files', (await shell(offered)) === '');
  const has = `(Test-Path '${classes}\\okerusample').ToString() + (Test-Path '${taken}')`;
  check('its links are gone, and only its own', (await shell(has)) === 'FalseTrue');
  await shell(`Remove-Item '${taken}' -Recurse`);
  await withChoices(made, place);
  await signedOnWindows(made, check);
  await fromStore(check);
}

async function withChoices(made: Made, usual: string): Promise<void> {
  const more = await extras(made, 164, 314);
  const installer = await made.cli('installer', 'app', '--out', 'asks', '--choices', ...more);
  const run = async (...args: string[]): Promise<number> => {
    // As it is, for /D= has no quotes
    const code = await shell(
      `(Start-Process '${installer}' -ArgumentList '${args.join(' ')}' -Wait -PassThru).ExitCode`,
    );
    return Number(code);
  };
  const mine = join(made.folder, 'My things');
  await mkdir(join(mine, 'page'), { recursive: true });
  const letter = join(mine, 'page', 'letter.txt');
  await Bun.write(letter, 'mine');

  // Into a folder with other things, which are not to be lost
  const hands = join(import.meta.dir, 'with/installer.cs');
  console.error(
    await shell(
      `Add-Type -Path '${hands}'; [Clicks]::Run('${installer}', '${mine}')`,
      'powershell',
    ),
  );
  const own = join(mine, ID);
  const program = join(own, 'notes.exe');
  check('it goes into a folder of its own', await exists(program));
  check('it is not where it usually goes', !(await exists(join(usual, 'notes.exe'))));
  const link = `Test-Path ([Environment]::GetFolderPath('Desktop') + '\\Sample.lnk')`;
  check('it is on the desktop', (await shell(link)) === 'True');
  const close = await opensFile(made, program);
  await close();

  await Bun.write(join(own, 'notes.txt'), 'mine');
  await Bun.write(join(own, 'page', 'old.js'), 'old');
  check('a new version installs', (await run('/S')) === 0);
  check('it goes where the old one was', !(await exists(join(own, 'page', 'old.js'))));
  check('it is nowhere else', !(await exists(join(usual, 'notes.exe'))));

  const other = join(made.folder, 'Other');
  check('another folder can be chosen', (await run('/S', `/D=${other}`)) === 0);
  check('it has moved there', (await exists(join(other, 'notes.exe'))) && !(await exists(program)));
  check('what was not of the app stays', await exists(join(own, 'notes.txt')));
  await Bun.$`${join(other, 'uninstall.exe')} /S _?=${other}`.quiet();
  check('it can be removed from there', !(await exists(join(other, 'notes.exe'))));
  check('it is gone from the desktop', (await shell(link)) === 'False');
  check('nothing else was removed', (await Bun.file(letter).text()) === 'mine');

  // The computers of the CI are used by an administrator
  check('it installs for everyone', (await run('/S', '/ALLUSERS')) === 0);
  const forAll = join(await shell('$env:ProgramFiles'), ID);
  check(`it is at ${forAll}`, await exists(join(forAll, 'notes.exe')));
  const entry = `Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${ID}`;
  const listed = `(Test-Path 'HKLM:\\${entry}').ToString() + (Test-Path 'HKCU:\\${entry}')`;
  check('everyone has it in the list of apps', (await shell(listed)) === 'TrueFalse');
  check('a new version stays for everyone', (await run('/S')) === 0);
  check('it still is', (await shell(listed)) === 'TrueFalse');
  await Bun.$`${join(forAll, 'uninstall.exe')} /S _?=${forAll}`.quiet();
  check('everyone is rid of it', (await shell(listed)) === 'FalseFalse');
}

await using made = await make();
const installer = await made.cli('installer', 'app', '--out', 'release', '--maker', 'Example');
console.error(`okeru-webview: ${installer} has ${String(Bun.file(installer).size)} bytes`);
const on = { darwin: onMac, win32: onWindows }[process.platform as string] ?? onLinux;
await on(made, installer);
if (problems.length > 0) process.exitCode = 1;
else console.error('okeru-webview: the installer does what it should');
