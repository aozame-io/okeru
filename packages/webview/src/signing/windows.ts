/** Signs programs for Windows, with `signtool` and a certificate of the store, or with a command that the maker of the app gives. */
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { exists } from '../../../core/src/folder';
import { ran } from '../../../core/src/ran';
import { FILE } from '../about';
import type { SignSettings } from '../model/options';
import { certificateFor, type Pkcs12 } from './secrets';

/** Any will do. Without it, what was signed is worth nothing once the certificate has ended. */
const TIMESTAMP = 'http://timestamp.digicert.com';

export type StoredCertificate = { thumbprint: string; until: string; name: string };

const STORE = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$x = 'System.Security.Cryptography.X509Certificates'
$store = New-Object "$x.X509Store" 'My', 'CurrentUser'
`;
/** Those that can sign programs today. Only what is always there: other parts of PowerShell do not load everywhere. */
const LIST = `${STORE}$store.Open('ReadOnly')
$now = [DateTime]::Now
foreach ($c in $store.Certificates) {
  if (-not $c.HasPrivateKey -or $c.NotAfter -lt $now -or $c.NotBefore -gt $now) { continue }
  $signs = $false
  foreach ($e in $c.Extensions) {
    if ($e.Oid.Value -eq '2.5.29.37') {
      foreach ($use in $e.EnhancedKeyUsages) { if ($use.Value -eq '1.3.6.1.5.5.7.3.3') { $signs = $true } }
    }
  }
  if ($signs) { [Console]::Out.WriteLine($c.Thumbprint + ' ' + $c.NotAfter.ToString('yyyy-MM-dd') + ' ' + $c.Subject) }
}
`;
/** Puts what is in the file into the store, and says what was not there before. */
const ADD = `${STORE}$store.Open('ReadWrite')
$all = New-Object "$x.X509Certificate2Collection"
$all.Import([Convert]::FromBase64String($env:OKERU_WINDOWS_CERTIFICATE), $env:OKERU_WINDOWS_CERTIFICATE_PASSWORD, 'UserKeySet, PersistKeySet')
foreach ($c in $all) {
  if ($store.Certificates.Find('FindByThumbprint', $c.Thumbprint, $false).Count -eq 0) {
    $store.Add($c)
    [Console]::Out.WriteLine('new ' + $c.Thumbprint)
  }
  if ($c.HasPrivateKey) { [Console]::Out.WriteLine('key ' + $c.Thumbprint) }
}
`;
/** The key is a file of its own, which stays when only the certificate goes. */
const REMOVE = `${STORE}$store.Open('ReadWrite')
foreach ($t in $env:OKERU_REMOVED.Split(' ')) {
  foreach ($c in $store.Certificates.Find('FindByThumbprint', $t, $false)) {
    if ($c.HasPrivateKey) {
      $key = [System.Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($c)
      if ($null -eq $key) { $key = [System.Security.Cryptography.X509Certificates.ECDsaCertificateExtensions]::GetECDsaPrivateKey($c) }
      if ($key -is [System.Security.Cryptography.RSACryptoServiceProvider]) { $key.PersistKeyInCsp = $false; $key.Clear() }
      elseif ($null -ne $key) { $key.Key.Delete() }
    }
    $store.Remove($c)
  }
}
`;

async function shell(script: string, env: Readonly<Record<string, string>> = {}): Promise<string> {
  const { code, out, error } = await ran(
    'powershell',
    [
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
      Buffer.from(script, 'utf16le').toString('base64'),
    ],
    { env },
  );
  if (code !== 0) throw new Error(`PowerShell failed (${String(code)}):\n${error}`);
  return out;
}

export const listedIn = (out: string): StoredCertificate[] =>
  Array.from(
    out.matchAll(/^([\dA-F]{40}) (\d{4}-\d\d-\d\d) (.*?)\r?$/gmu),
    ([, thumbprint = '', until = '', name = '']) => ({ thumbprint, until, name }),
  );
export const storedCertificates = async (): Promise<StoredCertificate[]> =>
  listedIn(await shell(LIST));

/** `wanted`: a part of its name, or its thumbprint, which some programs show with spaces. */
export function chosenOf(found: readonly StoredCertificate[], wanted?: string): string {
  const print = wanted?.replaceAll(/[\s:]/gu, '').toUpperCase();
  const fitting = found.filter(
    ({ thumbprint, name }) => wanted === undefined || thumbprint === print || name.includes(wanted),
  );
  const [first, second] = fitting;
  if (first === undefined)
    throw new Error(
      `there is no certificate${wanted === undefined ? '' : ` "${wanted}"`} for signing programs on this computer. Run: okeru-webview signing`,
    );
  if (second !== undefined)
    throw new Error(
      `there are several certificates. Say which one: sign: { windows: { certificate: '…' } }\n${fitting.map(({ thumbprint, until, name }) => `${thumbprint} (until ${until}) ${name}`).join('\n')}`,
    );
  return first.thumbprint;
}

/** A program of the newest Windows SDK, which does not put itself where programs are found. */
export async function kitProgram(program: string): Promise<string | undefined> {
  const kits = join(
    process.env['ProgramFiles(x86)'] ?? 'C:/Program Files (x86)',
    'Windows Kits/10/bin',
  );
  const names = await readdir(kits).catch(() => []);
  const paths = names
    .filter((name) => /^\d+(?:\.\d+)+$/u.test(name))
    .toSorted((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    .map((name) => join(kits, name, 'x64', `${program}.exe`));
  const there = await Promise.all(paths.map(exists));
  return paths.find((_, at) => there[at] === true);
}
export const signtool = (): Promise<string | undefined> => kitProgram('signtool');

async function withStored<T>(
  { bytes, password }: Pkcs12,
  task: (thumbprint: string) => Promise<T>,
): Promise<T> {
  let said: string;
  try {
    said = await shell(ADD, {
      OKERU_WINDOWS_CERTIFICATE: Buffer.from(bytes).toString('base64'),
      OKERU_WINDOWS_CERTIFICATE_PASSWORD: password,
    });
  } catch (error) {
    throw new Error(
      'the certificate cannot be read. Look at the password (OKERU_WINDOWS_CERTIFICATE_PASSWORD)',
      { cause: error },
    );
  }
  const of = (what: string): string[] =>
    [...said.matchAll(/^(new|key) ([\dA-F]{40})\r?$/gmu)].flatMap(([, kind, print = '']) =>
      kind === what ? [print] : [],
    );
  const [thumbprint] = of('key');
  const added = of('new');
  try {
    if (thumbprint === undefined)
      throw new Error('OKERU_WINDOWS_CERTIFICATE has a certificate, but not its key');
    return await task(thumbprint);
  } finally {
    if (added.length > 0) await shell(REMOVE, { OKERU_REMOVED: added.join(' ') });
  }
}

type Settings = NonNullable<SignSettings['windows']>;

/** Gives the command that signs `{file}`. */
export async function withWindowsSigner<T>(
  settings: Settings | undefined,
  task: (command: readonly string[]) => Promise<T>,
): Promise<T> {
  const { certificate, timestamp, command } = settings ?? {};
  if (command !== undefined) return task(command);
  const program = await signtool();
  if (program === undefined)
    throw new Error(
      'programs for Windows are signed with SignTool of the Windows SDK, which is not here: https://developer.microsoft.com/windows/downloads/windows-sdk',
    );
  const work = (thumbprint: string): Promise<T> =>
    task([
      program,
      'sign',
      '/sha1',
      thumbprint,
      '/fd',
      'SHA256',
      '/tr',
      timestamp ?? TIMESTAMP,
      '/td',
      'SHA256',
      FILE,
    ]);
  const given = certificateFor('WINDOWS');
  return given === undefined
    ? work(chosenOf(await storedCertificates(), certificate))
    : withStored(given, work);
}
