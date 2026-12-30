/**
 * Makes a package for the Microsoft Store, installs it as Windows does with one of the Store, uses the app and removes it. The Store would
 * sign it: here that is a certificate that only this computer trusts. Called by install.ts.
 */
import { join } from 'node:path';

import { noticeScheme } from '../../src/installer/store';
import { jumpLists } from './frame';
import { found, ID, make, type Made, STORE } from './made';
import { LINK } from './openLink';
import { builtHelper, type Check } from './signedHelper';

const PAGE = '[id] メモ.txt';

/** Without the modules of the newer PowerShell, which this one cannot load. */
async function shell(script: string): Promise<string> {
  const { PSModulePath: _, ...env } = process.env;
  const text = `$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; [Console]::OutputEncoding = [Text.UTF8Encoding]::new()\n${script}`;
  const encoded = Buffer.from(text, 'utf16le').toString('base64');
  const said =
    await Bun.$`powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ${encoded}`
      .env(env)
      .nothrow()
      .quiet();
  if (said.exitCode !== 0) throw new Error(`${script}\n${said.stderr.toString()}`);
  return said.stdout.toString().trim();
}
const opens = (what: string): Promise<string> =>
  shell(`Add-Type -Path '${join(import.meta.dir, 'store.cs')}'; [Opens]::${what}`);
const about = (what: string): Promise<string> =>
  shell(`(Get-AppxPackage -Name '${STORE.name}').${what}`);
const remove = (): Promise<string> =>
  shell(`Get-AppxPackage -Name '${STORE.name}' | Remove-AppxPackage`);

async function signed(file: string): Promise<void> {
  await shell(`$c = New-SelfSignedCertificate -Type Custom -KeyUsage DigitalSignature -Subject '${STORE.publisher}' -CertStoreLocation Cert:\\CurrentUser\\My -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}')
Export-Certificate -Cert $c -FilePath '${file}.cer' | Out-Null
Import-Certificate -FilePath '${file}.cer' -CertStoreLocation Cert:\\LocalMachine\\TrustedPeople | Out-Null
$tool = Get-ChildItem "\${env:ProgramFiles(x86)}\\Windows Kits\\10\\bin\\*\\x64\\signtool.exe" | Select-Object -Last 1
& $tool.FullName sign /fd SHA256 /sha1 $c.Thumbprint '${file}' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'it was not signed' }`);
}

type Said = {
  visits: number;
  login: boolean[];
  command: unknown[];
  helper: string;
  text: string;
  notice: string;
  pressed: string;
};
const isSaid = (said: object): said is Said => 'visits' in said;
const isBegun = (said: object): said is object => 'next' in said;

/** Opens the app for a file as `open` does it, and gives what the page said. */
async function visit({ folder }: Made, open: (file: string) => Promise<unknown>): Promise<Said> {
  const file = join(folder, 'store.txt');
  await Bun.write(file, 'first');
  await open(file);
  const said = await found(file, isSaid);
  // It has said it, and goes
  await Bun.sleep(3000);
  return said;
}

async function whileInstalled(made: Made, check: Check): Promise<void> {
  const place = await about('InstallLocation');
  check(`it is where Windows puts them: ${place}`, place.includes('WindowsApps'));
  const app = `${await about('PackageFamilyName')}!App`;
  const said = await visit(made, (file) => opens(`App('${app}', '"${file}"')`));
  console.error(said);
  check('the page has its files', said.text === 'yes');
  check('its helper answers', said.helper === 'yes');
  check('it can open at the login', Bun.deepEquals(said.login, [false, true, false]));
  check(
    'only the person can turn off its command',
    Bun.deepEquals(said.command, [true, 'NotAllowedError']),
  );
  const local = await shell('$env:LOCALAPPDATA');
  const kept = join(local, 'Packages', await about('PackageFamilyName'), 'LocalState', ID);
  check(
    `it stores things in its own place: ${kept}`,
    await Bun.file(join(kept, 'recent.json')).exists(),
  );

  const shown = `[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
@([Windows.UI.Notifications.ToastNotificationManager]::History.GetHistory('${app}')).ForEach({ $_.Content.DocumentElement.GetAttribute('launch') })`;
  const link = await shell(shown);
  check(
    `Windows has its notification: ${said.notice}, ${link}`,
    said.notice === 'on' && link.startsWith(`${noticeScheme(ID)}:`),
  );
  // As Windows does it for a press
  await shell(`Start-Process '${link}'`);
  await Bun.sleep(5000);

  const apps = join(local, 'Microsoft/WindowsApps');
  const again = await visit(
    made,
    (file) =>
      Bun.spawn(['cmd', '/d', '/c', 'notes', file], {
        env: { ...process.env, PATH: `${process.env['PATH'] ?? ''};${apps}` },
      }).exited,
  );
  check('a terminal opens it, and it knows what it stored', again.visits === 2);
  check('a press on its notification opens the page of it', again.pressed === 'opened');

  const file = join(made.folder, 'link.txt');
  await Bun.write(file, 'first');
  await opens(`App('${app}', '"${file}"')`);
  await found(file, isBegun);
  await shell(`Start-Process '${LINK}'`);
  const opened = await found(file, (one): one is { link: string } => 'link' in one);
  check(`its links open it: ${opened.link}`, opened.link === LINK);
  await Bun.sleep(3000);

  // The page takes a file with this name for one that it had before a reload, and writes at once
  const own = join(made.folder, 'again.okerusample');
  await Bun.write(own, 'first');
  const offered = await opens(`File('${own}', 'Sample')`);
  check(`it is offered for its files: ${offered}`, offered.split(', ').includes('Sample'));
  await found(own, isBegun);
  await Bun.sleep(3000);
}

export async function fromStore(check: Check): Promise<void> {
  await using made = await make(['login', 'notifications'], {}, {}, () => []);
  const { folder, cli } = made;
  await Bun.write(join(folder, 'page', PAGE), 'yes');
  const helper = ['--helper', await builtHelper(folder)];
  await cli(
    'page',
    '--id',
    ID,
    '--out',
    'app',
    '--command',
    'notes',
    '--allow',
    'login',
    '--allow',
    'notifications',
    ...helper,
  );
  const lists = await jumpLists();
  const file = await cli('installer', 'app', '--store');
  check(`it makes a package: ${file}`, file.endsWith('notes-1.2.3.msix'));
  await signed(file);
  await shell(`Add-AppxPackage -Path '${file}'`);
  try {
    await whileInstalled(made, check);
    check('its icon has a menu', (await jumpLists()) === lists + 1);
  } finally {
    await remove();
  }
  check('it is gone', (await shell(`@(Get-AppxPackage -Name '${STORE.name}').Count`)) === '0');

  // As whoever makes the app tries it, twice
  const mode = `Set-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\AppModelUnlock' AllowDevelopmentWithoutDevLicense -Type DWord -Value`;
  await shell(`${mode} 1`);
  const tried = async (): Promise<Said> => {
    await cli('installer', 'app', '--store', '--try');
    const family = await about('PackageFamilyName');
    return visit(made, (path) => opens(`App('${family}!App', '"${path}"')`));
  };
  try {
    const [first, second] = [await tried(), await tried()];
    check('it can be tried without a package', first.visits === 1 && first.text === 'yes');
    check('what it stored stays with the next one', second.visits === 2);
  } finally {
    await remove();
  }
}
