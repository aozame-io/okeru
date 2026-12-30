/**
 * Signs with the real programs of a Mac and of Windows, and with certificates that are made here: only this computer trusts them.
 * Apple notarizes nothing that they sign, so that part is in signing.test.ts, with answers as Apple writes them. Called by install.ts.
 */
import { generateKeyPairSync } from 'node:crypto';
import { chmod, mkdir, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { programIn } from '../../src/index';
import { ID, type Made } from './made';
import { answers, beside, builtHelper, type Check, helperIsSigned } from './signedHelper';

/** Runs the app that was signed, and gives whether it did what it should. */
type Opens = (program: string) => Promise<void>;

/** With all that a line for another program could trip over. */
const PASSWORD = String.raw`a "b" \c $d 'e' %f%`;

async function failure(made: Made, ...args: string[]): Promise<string> {
  const path = join(made.folder, 'node_modules/@okeru/webview/dist/cli.js');
  const { exitCode, stderr } = await Bun.$`${process.execPath} ${path} ${args}`
    .cwd(made.folder)
    .nothrow()
    .quiet();
  return exitCode === 0 ? '' : stderr.toString();
}
const say = (made: Made, ...args: string[]): Promise<string> =>
  Bun.$`${process.execPath} ${join(made.folder, 'node_modules/@okeru/webview/dist/cli.js')} ${args}`
    .cwd(made.folder)
    .text();

async function having<T>(env: Record<string, string>, task: () => Promise<T>): Promise<T> {
  const before = { ...process.env };
  Object.assign(process.env, env);
  try {
    return await task();
  } finally {
    Object.keys(env).forEach((name) => {
      process.env[name] = before[name] ?? '';
    });
  }
}

/**
 * A key in the form that App Store Connect gives out, with the name of the curve twice. `notarytool` crashes on the shorter form that
 * most other programs write, so this also tells whether the key is handed on as it was.
 */
function notaryKey(): string {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const inside = privateKey.export({ type: 'sec1', format: 'der' });
  const curve = Buffer.from('301306072a8648ce3d020106082a8648ce3d030107', 'hex');
  const body = Buffer.concat([
    Uint8Array.of(2, 1, 0),
    curve,
    Uint8Array.of(4, inside.length),
    inside,
  ]);
  const lines = Buffer.concat([Uint8Array.of(48, 129, body.length), body])
    .toString('base64')
    .replaceAll(/.{64}/gu, '$&\n');
  const line = (word: string): string => `-----${word} PRIVATE KEY-----`;
  return [line('BEGIN'), lines, line('END')].join('\n');
}

/** What Apple does with the request of `okeru-webview signing`: a certificate for the same key. */
async function issued(folder: string, request: string): Promise<string[]> {
  const openssl = '/usr/bin/openssl';
  const [key, ca] = [join(folder, 'ca.key'), join(folder, 'ca.pem')];
  const settings = join(folder, 'ca.cnf');
  await Bun.write(
    settings,
    '[req]\ndistinguished_name=n\nx509_extensions=v\nprompt=no\n[n]\nCN=okeru test CA\n[v]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\nsubjectKeyIdentifier=hash\n',
  );
  const made = ['-newkey', 'rsa:2048', '-nodes', '-days', '2', '-keyout', key, '-out', ca];
  await Bun.$`${openssl} req -x509 -sha256 ${made} -config ${settings}`.quiet();
  await Bun.$`sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain ${ca}`;
  const kinds = [
    { kind: 'Application', use: 'codeSigning' },
    { kind: 'Installer', use: '1.2.840.113635.100.4.13' },
  ];
  // The request is signed anew for each, since its own name is not the one that Apple gives
  return Promise.all(
    kinds.map(async ({ kind, use }, at) => {
      const [extensions, pem, cer] = ['cnf', 'pem', 'cer'].map((ending) =>
        join(folder, `developerID_${kind}.${ending}`),
      ) as [string, string, string];
      await Bun.write(
        extensions,
        `basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,${use}\n`,
      );
      const publicKey = join(folder, `${kind}.pub`);
      await Bun.$`${openssl} req -in ${request} -pubkey -noout -out ${publicKey}`.quiet();
      const own = join(folder, `${kind}.csr`);
      const other = join(folder, `${kind}.key`);
      const subject = `/CN=Developer ID ${kind}: Okeru Test (ABCDE12345)`;
      await Bun.$`${openssl} req -new -newkey rsa:2048 -nodes -keyout ${other} -subj ${subject} -out ${own}`.quiet();
      const by = ['-CA', ca, '-CAkey', key, '-set_serial', String(at + 2), '-days', '90'];
      // That of the system does not know -force_pubkey
      await Bun.$`openssl x509 -req -sha256 -in ${own} -force_pubkey ${publicKey} ${by} -extfile ${extensions} -out ${pem}`.quiet();
      await Bun.$`${openssl} x509 -in ${pem} -outform DER -out ${cer}`.quiet();
      return cer;
    }),
  );
}

export async function signedOnMac(made: Made, check: Check, opens: Opens): Promise<void> {
  const { folder } = made;
  // The first run says what to do, and has made what Apple wants
  const first = await say(made, 'signing');
  console.error(first);
  const request = join(
    homedir(),
    'Library/Application Support/okeru/signing/okeru.certSigningRequest',
  );
  check('it says what to do first', first.startsWith('○') && first.includes(request));
  const cers = await issued(folder, request);

  // Not the real ones: they would ask Apple and GitHub
  const [bin, given] = [join(folder, 'bin'), join(folder, 'given')];
  await Promise.all([mkdir(bin), mkdir(given)]);
  const program = async (name: string, text: string): Promise<void> => {
    await Bun.write(join(bin, name), `#!${process.execPath}\n${text}`);
    await chmod(join(bin, name), 0o755);
  };
  await Promise.all([
    program('xcrun', ''),
    program(
      'gh',
      `await Bun.write(${JSON.stringify(given)} + '/' + process.argv[4], await Bun.stdin.text());`,
    ),
  ]);
  const notary = join(folder, 'AuthKey_ABCDE12345.p8');
  await Bun.write(notary, notaryKey());
  const issuer = '12345678-90ab-cdef-1234-567890abcdef';
  const PATH = `${bin}:${process.env['PATH'] ?? ''}`;
  await having({ PATH }, async () => {
    const taken = await say(made, 'signing', ...cers, notary, '--issuer', issuer);
    console.error(taken);
    check('all is there', !taken.includes('○') && taken.includes('Okeru Test (ABCDE12345), until'));
    // A new one for the same key, as in the next year
    const again = await say(made, 'signing', ...cers);
    check('it takes one again', !again.includes('○'));
    await say(made, 'signing', '--github', 'example/app');
  });
  const sent = await Bun.file(join(given, 'OKERU_APPLE_KEY')).text();
  check('the key is as it was', sent === (await Bun.file(notary).text()));
  const names = await readdir(given);
  check(`GitHub has it all: ${names.join(' ')}`, names.length === 5);
  const secrets = Object.fromEntries(
    await Promise.all(
      names.map(async (name) => [name, await Bun.file(join(given, name)).text()] as const),
    ),
  );

  // From here on, as on a server: only what is in the environment
  const listed = await Bun.$`security find-identity -v`.text();
  const hashes = [...listed.matchAll(/([\dA-F]{40}) "Developer ID/gu)].map(([, hash = '']) => hash);
  await hashes.reduce(async (before, hash) => {
    await before;
    await Bun.$`security delete-identity -Z ${hash}`.quiet().nothrow();
  }, Promise.resolve());
  const lists = await Bun.$`security list-keychains -d user`.text();
  const none = await failure(made, 'installer', 'app', '--sign');
  check(`it says that there is no certificate: ${none}`, none.includes('okeru-webview signing'));

  const help = ['--helper', await builtHelper(folder)];
  const app = await made.cli('page', '--id', ID, '--out', 'camera', '--allow', 'camera', ...help);
  const file = join(folder, 'okeru.config.ts');
  await having(secrets, async () => {
    const refused = await failure(made, 'installer', 'camera', '--sign');
    check(`Apple refuses this key: ${refused}`, refused.includes('401'));
    await Bun.write(
      file,
      'export default { webview: { installer: { sign: { mac: { notarize: false } } } } };',
    );
    const locked = { OKERU_APPLE_CERTIFICATE_PASSWORD: PASSWORD };
    const wrong = await having(locked, () => failure(made, 'installer', 'camera'));
    check(
      `a wrong password is said, and not shown: ${wrong}`,
      wrong.includes('Look at the password') && !wrong.includes('$d'),
    );
    // Locked with a password that is hard to pass on
    const [old, pem, p12] = ['old.p12', 'old.pem', 'new.p12'].map((name) => join(folder, name)) as [
      string,
      string,
      string,
    ];
    await Bun.write(old, Buffer.from(secrets['OKERU_APPLE_CERTIFICATE'] ?? '', 'base64'));
    const env = { ...process.env, NEW: PASSWORD };
    await Bun.$`/usr/bin/openssl pkcs12 -in ${old} -nodes -passin env:OKERU_APPLE_CERTIFICATE_PASSWORD -out ${pem}`
      .env(env)
      .quiet();
    await Bun.$`/usr/bin/openssl pkcs12 -export -in ${pem} -passout env:NEW -out ${p12}`
      .env(env)
      .quiet();
    const bytes = await Bun.file(p12).bytes();
    const hard = { ...locked, OKERU_APPLE_CERTIFICATE: bytes.toBase64() };
    const disk = await having(hard, () => made.cli('installer', 'camera', '--out', 'signed'));
    const said = await Bun.$`codesign --display --verbose=4 ${app} 2>&1`.text();
    console.error(said);
    check('the app is signed', said.includes('Developer ID Application: Okeru Test (ABCDE12345)'));
    check(
      'it is ready for notarizing',
      /flags=\S*runtime/u.test(said) && /^Timestamp=/mu.test(said),
    );
    const may = await Bun.$`codesign --display --entitlements - --xml ${app}`.text();
    check('it may use the camera', may.includes('device.camera') && !may.includes('audio-input'));
    await helperIsSigned(app, check);
    await Bun.$`codesign --verify --strict --deep ${app}`;
    await Bun.$`codesign --verify --strict ${disk}`;
    await opens(join(app, 'Contents/MacOS/sample'));

    const pkg = await made.cli('installer', 'camera', '--out', 'signed', '--choices');
    const signer = await Bun.$`pkgutil --check-signature ${pkg}`.nothrow().text();
    console.error(signer);
    check('the .pkg is signed', signer.includes('Developer ID Installer: Okeru Test (ABCDE12345)'));
    const plain = await made.cli('installer', 'app', '--out', 'plain', '--no-sign');
    const unsigned = await Bun.$`codesign --verify ${plain}`.nothrow().quiet();
    check('--no-sign leaves it out', unsigned.exitCode !== 0);
  });
  check(
    'the keychains are as before',
    (await Bun.$`security list-keychains -d user`.text()) === lists,
  );
  await Bun.file(file).delete();
}

const shell = async (script: string, env: Record<string, string> = {}): Promise<string> => {
  const said = await Bun.$`pwsh -NoProfile -Command ${script}`
    .env({ ...process.env, ...env })
    .text();
  return said.trim();
};
const signerOf = (path: string): Promise<string> =>
  shell(
    `$s = Get-AuthenticodeSignature '${path}'; "$($s.SignerCertificate.Subject) $($null -ne $s.TimeStamperCertificate)"`,
  );
const COUNT = `@(Get-ChildItem Cert:\\CurrentUser\\My | Where-Object Subject -eq 'CN=okeru test').Count`;
/** Each key is a file. */
const KEYS = `@(Get-ChildItem $env:APPDATA\\Microsoft\\Crypto -Recurse -File -Force).Count`;

export async function signedOnWindows(made: Made, check: Check): Promise<void> {
  const pfx = join(made.folder, 'test.pfx');
  await shell(
    `$c = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=okeru test' -CertStoreLocation Cert:\\CurrentUser\\My
[IO.File]::WriteAllBytes('${pfx}', $c.Export('Pfx', $env:SECRET))
Remove-Item $c.PSPath -DeleteKey`,
    { SECRET: PASSWORD },
  );
  const none = await failure(made, 'installer', 'app', '--sign');
  check(`it says that there is no certificate: ${none}`, none.includes('okeru-webview signing'));
  console.error(await say(made, 'signing'));

  const bytes = await Bun.file(pfx).bytes();
  const secrets = {
    OKERU_WINDOWS_CERTIFICATE: bytes.toBase64(),
    OKERU_WINDOWS_CERTIFICATE_PASSWORD: PASSWORD,
  };
  const wrong = await having({ ...secrets, OKERU_WINDOWS_CERTIFICATE_PASSWORD: 'other' }, () =>
    failure(made, 'installer', 'app', '--sign'),
  );
  check(`a wrong password is said: ${wrong}`, wrong.includes('Look at the password'));
  const kept = await shell(KEYS);
  const setup = await having(secrets, () =>
    made.cli('installer', 'app', '--out', 'signed', '--sign'),
  );
  const right = 'CN=okeru test True';
  const [program, installer] = await Promise.all([made.program, setup].map(signerOf));
  check(`the program is signed: ${program ?? ''}`, program === right);
  check(`the installer is signed: ${installer ?? ''}`, installer === right);
  check('the certificate is gone from the store', (await shell(COUNT)) === '0');
  check(`its key is gone too: ${kept}`, (await shell(KEYS)) === kept);

  await Bun.$`${setup} /S`.quiet();
  const place = join(await shell('$env:LOCALAPPDATA'), 'Programs', ID);
  const uninstall = join(place, 'uninstall.exe');
  const removes = await signerOf(uninstall);
  check(`what removes it is signed: ${removes}`, removes === right);
  await Bun.$`${uninstall} /S _?=${place}`.quiet();

  // The same from the store, as with one on a device
  await shell(
    `Import-PfxCertificate -FilePath '${pfx}' -CertStoreLocation Cert:\\CurrentUser\\My -Password (ConvertTo-SecureString $env:SECRET -AsPlainText -Force) | Out-Null`,
    { SECRET: PASSWORD },
  );
  const found = await say(made, 'signing');
  check(`it finds the one of the store: ${found}`, found.includes('CN=okeru test, until'));
  const help = ['--helper', await builtHelper(made.folder)];
  const helped = await made.cli('page', '--id', ID, '--out', 'helped', ...help);
  const stored = await made.cli('installer', 'helped', '--out', 'stored', '--sign');
  check('it signs with it', (await signerOf(stored)) === right);
  const helper = beside(programIn(helped));
  check('the helper is signed too', (await signerOf(helper)) === right);
  check('it runs so', await answers(helper));
  check('and leaves it there', (await shell(COUNT)) === '1');
  await shell(
    `Get-ChildItem Cert:\\CurrentUser\\My | Where-Object Subject -eq 'CN=okeru test' | ForEach-Object { Remove-Item $_.PSPath -DeleteKey }`,
  );
}
