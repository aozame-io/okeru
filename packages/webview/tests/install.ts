/**
 * Makes an installer, installs the app with it, opens a file with the app that is installed, and removes it again. It changes the
 * computer that it runs on, so it is for the CI: `mise run test:installer`.
 */
import { join } from 'node:path';

import { ends, found, ID, make, type Made } from './made';

const ENDING = '.okerusample';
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
  const close = await opensFile(made, `/opt/${ID}/sample`);
  await close();
  await Bun.$`${[...root, 'apt-get']} remove -y ${ID}`.quiet();
  check('nothing is left of it', !(await exists(`/opt/${ID}`)));
}

async function onMac(made: Made, installer: string): Promise<void> {
  const disk = join(made.folder, 'disk');
  await Bun.$`hdiutil attach -nobrowse -readonly -mountpoint ${disk} ${installer}`.quiet();
  const into = join(made.folder, 'Installed.app');
  try {
    check('the folder to drag it to is there', await exists(join(disk, 'Applications')));
    await Bun.$`cp -R ${join(disk, 'Sample.app')} ${into}`;
  } finally {
    await Bun.$`hdiutil detach -force ${disk}`.quiet();
  }
  await Bun.$`codesign --verify --deep --strict ${into}`;
  const close = await opensFile(made, join(into, 'Contents/MacOS/sample'));
  await close();
}

const shell = async (script: string): Promise<string> => {
  const said = await Bun.$`pwsh -NoProfile -Command ${script}`.text();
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
  const program = join(place, 'sample.exe');
  const classes = `HKCU:\\Software\\Classes`;
  const command = await shell(`(Get-Item '${classes}\\${ID}\\shell\\open\\command').GetValue('')`);
  check(`files are opened with it: ${command}`, command === `"${program}" "%1"`);
  const offered = `(Get-Item '${classes}\\${ENDING}\\OpenWithProgids').GetValueNames() -join ','`;
  check('the app is offered for its files', (await shell(offered)) === ID);
  const listed = `Test-Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${ID}'`;
  check('it is in the list of apps', (await shell(listed)) === 'True');
  const link = `Test-Path ([Environment]::GetFolderPath('Programs') + '\\Sample.lnk')`;
  check('it is in the start menu', (await shell(link)) === 'True');

  const close = await opensFile(made, program);
  check('nothing is replaced while it is open', (await install()) === 2);
  await close();
  check('it installs again over itself', (await install()) === 0);
  // `_?` lets it wait until it is done, and then it cannot remove itself
  await Bun.$`${join(place, 'uninstall.exe')} /S _?=${place}`.quiet();
  check('the program is gone', !(await exists(program)) && !(await exists(join(place, 'page'))));
  check('it is gone from the list of apps', (await shell(listed)) === 'False');
  check('it is gone from the start menu', (await shell(link)) === 'False');
  check('it is gone from its files', (await shell(offered)) === '');
}

await using made = await make();
const installer = await made.cli('installer', 'app', '--out', 'release', '--maker', 'Example');
console.error(`okeru-webview: ${installer} has ${String(Bun.file(installer).size)} bytes`);
const on = { darwin: onMac, win32: onWindows }[process.platform as string] ?? onLinux;
await on(made, installer);
if (problems.length > 0) process.exitCode = 1;
else console.error('okeru-webview: the installer does what it should');
