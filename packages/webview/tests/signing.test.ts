/** What is asked of the systems before an app is signed. The real `codesign` and `signtool` are in signing.ts. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { chmod, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { scriptFor } from '../src/installer/setup';
import { entitlementsFor } from '../src/macApp';
import { aboutOf, installerOf } from '../src/model/about';
import { configOf, installerSettings } from '../src/model/options';
import type { SignOptions } from '../src/options';
import { signerOf, signWith } from '../src/signing/command';
import { identitiesIn } from '../src/signing/keychain';
import { chosen, reasonsIn, withMacSigner } from '../src/signing/mac';
import { written } from '../src/signing/prepare';
import { certificateFor, notaryKey } from '../src/signing/secrets';
import { chosenOf, listedIn } from '../src/signing/windows';

const about = aboutOf({
  id: 'io.example.Memo',
  name: 'Memo',
  program: 'memo',
  version: '1.2.3',
  allow: ['camera', 'tray'],
  kinds: [],
});
const before = { ...process.env };
let folder = '';
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'okeru signing '));
});
afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});
/** Only for one test. */
async function having(env: Record<string, string>, task: () => unknown): Promise<void> {
  Object.assign(process.env, env);
  try {
    await task();
  } finally {
    Object.keys(env).forEach((name) => {
      const old = before[name];
      // oxlint-disable-next-line typescript/no-dynamic-delete -- an empty one is not a missing one
      if (old === undefined) delete process.env[name];
      else process.env[name] = old;
    });
  }
}

const HASH = 'A'.repeat(40);
const NAME = 'Developer ID Application: 青木 (A) (ABCDE12345)';
const LISTED = `  1) ${HASH} "${NAME}"
  2) ${'B'.repeat(40)} "Apple Development: someone (ZZZZZ12345)"
  3) ${'C'.repeat(40)} "Developer ID Installer: 青木 (A) (ABCDE12345)"
     3 valid identities found`;

test('a password in the file is said to do nothing there', () => {
  const said = (sign: unknown): string => {
    const found = configOf({ installer: { sign } });
    return 'wrong' in found ? found.wrong : JSON.stringify(found.value);
  };
  expect(said({ mac: { password: 'x' } })).toBe(
    '`installer.sign.mac.password`: there is no such option',
  );
  expect(said({ windows: { command: ['sign'] } })).toContain('it has to have {file}');
  expect(said('yes')).toContain('true or false');
  expect(said({ mac: { team: 'me' } })).toContain('ABCDE12345');
  expect(said(true)).toBe('{"installer":{"sign":true}}');
  expect(installerSettings({ app: 'a', outdir: 'b' }).sign).toBe(false);
  const sign: SignOptions = { mac: { notarize: false }, windows: { command: ['a', '{file}'] } };
  expect(installerSettings({ app: 'a', outdir: 'b', sign }).sign).toEqual(sign as never);
});

test('only certificates for apps outside of the store are taken', () => {
  const found = identitiesIn(LISTED);
  expect(found.map(({ kind, team }) => [kind, team])).toEqual([
    ['Developer ID Application', 'ABCDE12345'],
    ['Developer ID Installer', 'ABCDE12345'],
  ]);
  expect(chosen(found, 'Developer ID Application')).toMatchObject({ hash: HASH, name: NAME });
  expect(() => chosen(found, 'Developer ID Application', 'OTHER12345')).toThrow(
    'of the team OTHER',
  );
  const [first] = found;
  if (first === undefined) throw new Error('none');
  const other = {
    ...first,
    hash: 'D'.repeat(40),
    name: 'Developer ID Application: B (B)',
    team: 'B',
  };
  expect(() => chosen([first, other], 'Developer ID Application')).toThrow('several teams');
  // One that was renewed
  expect(chosen([first, { ...first, hash: 'E'.repeat(40) }], first.kind).hash).toBe(HASH);
});

test('a certificate for Windows is found by its name or by its thumbprint', () => {
  const found = listedIn(
    `${HASH} 2027-01-02 CN=Example, O=Example\r\n${'B'.repeat(40)} 2027-01-02 CN=Other\r\n`,
  );
  expect(found[0]).toEqual({
    thumbprint: HASH,
    until: '2027-01-02',
    name: 'CN=Example, O=Example',
  });
  expect(() => chosenOf(found)).toThrow('several certificates');
  expect(chosenOf(found, 'O=Example')).toBe(HASH);
  expect(chosenOf(found, 'aa '.repeat(20))).toBe(HASH);
  expect(() => chosenOf([])).toThrow('okeru-webview signing');
});

test('the camera is there after notarizing, and nothing that was not asked for', () => {
  const text = entitlementsFor(about);
  expect(text).toContain('<key>com.apple.security.device.camera</key><true/>');
  expect(text).not.toContain('audio-input');
});

const PEM = '-----BEGIN PRIVATE KEY-----\nMIGH\n-----END PRIVATE KEY-----\n';
const NOTARY = {
  OKERU_APPLE_KEY: PEM,
  OKERU_APPLE_KEY_ID: 'ABCDE12345',
  OKERU_APPLE_ISSUER_ID: '12345678-90ab-cdef-1234-567890abcdef',
};
test('what is wrong with a secret is said without the secret', async () => {
  expect(certificateFor('APPLE')).toBeUndefined();
  // GitHub gives an empty one for one that is not there
  await having({ OKERU_APPLE_CERTIFICATE: '', OKERU_APPLE_KEY: '' }, () => {
    expect(certificateFor('APPLE')).toBeUndefined();
    expect(notaryKey()).toBeUndefined();
  });
  await having({ OKERU_APPLE_CERTIFICATE: 'no!secret' }, () => {
    expect(() => certificateFor('APPLE')).toThrow(/^(?!.*secret).*base64/u);
  });
  await having(
    { OKERU_WINDOWS_CERTIFICATE: 'YW\nJj\n', OKERU_WINDOWS_CERTIFICATE_PASSWORD: 'p' },
    () => {
      expect(certificateFor('WINDOWS')).toEqual({
        bytes: Buffer.from('abc'),
        password: 'p' as never,
      });
    },
  );
  await having({ ...NOTARY, OKERU_APPLE_KEY_ID: '' }, () => {
    expect(() => notaryKey()).toThrow('but OKERU_APPLE_KEY_ID is not');
  });
  await having({ ...NOTARY, OKERU_APPLE_KEY: '/path/hidden.p8' }, () => {
    expect(() => notaryKey()).toThrow(/^(?!.*hidden).*AuthKey/u);
  });
});

const isWindows = process.platform === 'win32';
async function program(name: string, text: string): Promise<string> {
  const path = join(folder, name);
  await Bun.write(path, `#!${process.execPath}\n${text}`);
  await chmod(path, 0o755);
  return path;
}
const heard = async (): Promise<string[]> => {
  const text = await Bun.file(join(folder, 'heard')).text();
  return text.trim().split('\n');
};
const HEAR = String.raw`import { appendFileSync } from 'node:fs';
import { basename, join } from 'node:path';
const args = process.argv.slice(2);
const secrets = Object.keys(process.env).filter((name) => /^OKERU_/.test(name));
appendFileSync(join(import.meta.dir, 'heard'), [basename(process.argv[1]), ...args, ...secrets].join(' ') + '\n');
`;

test.skipIf(isWindows)('Apple is asked, and its answer is put to the installer', async () => {
  // No Mac here, and nobody but Apple notarizes. What each program says is as Apple writes it down
  await Promise.all([
    program('security', `console.log(${JSON.stringify(LISTED)})`),
    program('codesign', HEAR),
    program(
      'xcrun',
      `${HEAR}
if (args[1] === 'submit') console.log('{"id":"1-2","message":"Successfully uploaded file","path":"a"}');
if (args[1] === 'wait') console.log('{"id":"1-2","status":"' + process.env.ANSWER + '","message":"done"}');
if (args[1] === 'log') console.log('{"status":"Invalid","issues":[{"severity":"error","path":"a.app/a","message":"It is not signed.","docUrl":null}]}');`,
    ),
  ]);
  const work = (): Promise<void> =>
    withMacSigner(true, undefined, async (signer) => {
      await signer.signApp('a.app', about);
      expect(signer.forPkg).toEqual([
        '--sign',
        'Developer ID Installer: 青木 (A) (ABCDE12345)',
        '--timestamp',
      ]);
      await signer.notarize('a.pkg');
    });
  const env = {
    PATH: `${folder}:${before['PATH'] ?? ''}`,
    ...NOTARY,
    OKERU_UPDATE_KEY: PEM,
    OKERU_UPDATE_KEY_PASSWORD: 'p',
  };
  await having({ ...env, ANSWER: 'Accepted' }, work);
  const said = await heard();
  expect(said[0]).toStartWith('xcrun notarytool history --key ');
  expect(said[0]).toContain('--key-id ABCDE12345 --issuer 12345678-');
  expect(said[1]).toMatch(
    /^codesign --force --timestamp --sign A{40} --options runtime --entitlements \S.* a\.app$/u,
  );
  expect(said[3]).toStartWith('xcrun notarytool submit a.pkg');
  expect(said[4]).toStartWith('xcrun notarytool wait 1-2');
  expect(said[5]).toBe('xcrun stapler staple a.pkg');
  // Neither in the arguments nor in what the programs are given
  expect(said.join('\n')).not.toMatch(/MIGH|OKERU_/u);
  await having({ ...env, ANSWER: 'Invalid' }, () =>
    expect(work()).rejects.toThrow('(Invalid):\n- a.app/a: It is not signed.'),
  );
});

test('a log that has another form is shown as it is', () => {
  expect(reasonsIn('{"statusSummary":"Archive contains critical validation errors"}')).toBe(
    'Archive contains critical validation errors',
  );
  expect(reasonsIn('nothing')).toBe('nothing');
});

test.skipIf(isWindows)('a command signs the file that it is given', async () => {
  const sign = await program('sign', `await Bun.write(process.argv[2], 'signed')`);
  const file = join(folder, 'a $& file.exe');
  await signWith([sign, '{file}'], file);
  expect(await Bun.file(file).text()).toBe('signed');
  const wrong = await program('wrong', `console.error('no such key'); process.exit(3)`);
  await expect(signWith([wrong, '{file}'], file)).rejects.toThrow('no such key');
});

test.skipIf(Bun.which('makensis') === null)(
  'NSIS has the program signed that removes the app',
  async () => {
    const home = join(folder, 'app');
    await Promise.all([
      ...['memo.exe', 'page.js', 'NOTICES.txt', 'okeru.json', 'page/a'].map((name) =>
        Bun.write(join(home, name), name),
      ),
      program(
        'note',
        `await Bun.write(${JSON.stringify(join(folder, 'removes'))}, Bun.file(process.argv[2]))`,
      ),
    ]);
    const make = async (sign: readonly string[]): Promise<number> => {
      const helper = join(folder, 'sign.mjs');
      await Bun.write(helper, signerOf(sign));
      const text = scriptFor({
        ...installerOf({ about, home, maker: 'A', choices: false, outdir: folder }),
        path: join(folder, 'memo-setup.exe'),
        signer: [process.execPath, helper],
      });
      await Bun.write(join(folder, 'setup.nsi'), `\u{FEFF}${text}`);
      const { exitCode } = await Bun.$`makensis -WX ${join(folder, 'setup.nsi')}`
        .env({ ...process.env, LC_ALL: 'C.UTF-8' })
        .nothrow()
        .quiet();
      return exitCode;
    };
    expect(await make([join(folder, 'note'), '{file}'])).toBe(0);
    const removes = await Bun.file(join(folder, 'removes')).bytes();
    expect(Buffer.from(removes.subarray(0, 2)).toString()).toBe('MZ');
    // One that cannot be signed is not handed out
    expect(await make([process.execPath, '-e', 'process.exit(1)', '{file}'])).not.toBe(0);
  },
);

test('only the next step is explained', () => {
  const steps = [
    { done: true, what: 'one', how: ['until 2027'] },
    { done: false, what: 'two', how: ['do this'] },
    { done: false, what: 'three', how: ['do that'] },
  ];
  expect(written(steps)).toBe('✓ one\n    until 2027\n○ two\n    do this\n○ three');
});
