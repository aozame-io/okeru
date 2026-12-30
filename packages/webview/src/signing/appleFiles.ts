/**
 * What signing for a Mac takes: two or three files that Apple gives, and a key that only this computer has. All of it lies in one
 * folder, where the keys are locked with a password that the keychain keeps. So the same can be given to a server later.
 */
import {
  createPrivateKey,
  generateKeyPair,
  type KeyObject,
  randomBytes,
  X509Certificate,
} from 'node:crypto';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { promisify } from 'node:util';

import { object } from 'valibot';

import { exists } from '../../../core/src/folder';
import { read, readJson } from '../../../core/src/model/read';
import { ran } from '../../../core/src/ran';
import { run } from '../run';
import { type Kind, security } from './keychain';
import { PROFILE } from './mac';
import type { Told } from './prepare';
import { IssuerId, KeyId, Password } from './secrets';

const HOME = join(homedir(), 'Library/Application Support/okeru/signing');
const at = (name: string): string => join(HOME, name);
const KEY = at('certificate.key');
export const REQUEST = at('okeru.certSigningRequest');
const NOTARY = at('notary.json');
const Notary = object({ id: KeyId, issuer: IssuerId });
const FILES: Readonly<Record<Kind, string>> = {
  'Developer ID Application': at('application.cer'),
  'Developer ID Installer': at('installer.cer'),
};
/** That of the system: what a newer one writes, the keychain cannot always read. */
const OPENSSL = '/usr/bin/openssl';
const itemOf = (what: string): string[] => ['-a', 'okeru', '-s', `okeru ${what}`];
const PASSWORD = itemOf('signing');
const NOTARY_KEY = itemOf('notarizing');

async function kept(item: readonly string[]): Promise<string | undefined> {
  const { code, out } = await ran('security', ['find-generic-password', ...item, '-w']);
  return code === 0 ? out : undefined;
}

async function password(): Promise<Password> {
  const known = read(Password, await kept(PASSWORD));
  if (known !== undefined) return known;
  if (await exists(KEY))
    throw new Error(
      `the keychain has no password for ${HOME} any more. Move that folder away, and begin again`,
    );
  const made = randomBytes(24).toString('hex');
  await security(['add-generic-password', ...PASSWORD, '-w', made], [made]);
  return password();
}
const locked = (key: KeyObject, passphrase: string): string | Buffer =>
  key.export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase });
const unlocked = async (path: string): Promise<KeyObject> =>
  createPrivateKey({ key: await readFile(path), passphrase: await password() });

async function openssl(words: readonly string[]): Promise<void> {
  const { code, error } = await ran(OPENSSL, words, { env: { OKERU_PASSWORD: await password() } });
  if (code !== 0) throw new Error(`openssl ${words[0] ?? ''} failed (${String(code)}):\n${error}`);
}

/** What Apple is given: it says that this computer has the key, and not the key. */
export async function request(): Promise<void> {
  await mkdir(HOME, { recursive: true, mode: 0o700 });
  await chmod(HOME, 0o700);
  if (!(await exists(KEY))) {
    const { privateKey } = await promisify(generateKeyPair)('rsa', { modulusLength: 2048 });
    await writeFile(KEY, locked(privateKey, await password()), { mode: 0o600 });
  }
  if (await exists(REQUEST)) return;
  const from = ['-new', '-sha256', '-key', KEY, '-passin', 'env:OKERU_PASSWORD'];
  await openssl(['req', ...from, '-subj', '/CN=okeru', '-out', REQUEST]);
}

const nameOf = ({ subject }: X509Certificate): string =>
  /^CN=(.+)$/mu.exec(subject)?.[1] ?? subject.replaceAll('\n', ', ');
async function certificateIn(path: string): Promise<X509Certificate> {
  try {
    return new X509Certificate(await readFile(path));
  } catch (error) {
    throw new Error(`${path} is no certificate`, { cause: error });
  }
}

/** The key with its certificates, as other computers take it. */
async function bundled(folder: string): Promise<string> {
  const taken = await Promise.all(
    Object.values(FILES).map(async (path) =>
      (await exists(path)) ? [await certificateIn(path)] : [],
    ),
  );
  const [certificates, bundle] = [join(folder, 'all.pem'), join(folder, 'all.p12')];
  await writeFile(certificates, taken.flat().map(String).join('\n'));
  const lock = ['-passin', 'env:OKERU_PASSWORD', '-passout', 'env:OKERU_PASSWORD'];
  await openssl(['pkcs12', '-export', '-inkey', KEY, '-in', certificates, ...lock, '-out', bundle]);
  return bundle;
}

async function inFolder<T>(task: (folder: string) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), 'okeru-signing-'));
  try {
    return await task(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** From Apple, for the key that is here. */
async function takeCertificate(path: string): Promise<void> {
  const certificate = await certificateIn(path);
  const name = nameOf(certificate);
  const kind = Object.keys(FILES).find((one) => name.startsWith(`${one}: `));
  if (kind === undefined)
    throw new Error(
      `${path} is "${name}". What is wanted is one called "Developer ID Application". Choose that when you make it`,
    );
  if (!(await exists(KEY)) || !certificate.checkPrivateKey(await unlocked(KEY)))
    throw new Error(
      `${path} was made for another key than the one here. Make a new one, and give Apple this file: ${REQUEST}`,
    );
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it is one of these names
  await writeFile(FILES[kind as Kind], certificate.raw);

  const keychain = /"(.+)"/u.exec(await run('security', 'default-keychain', '-d', 'user'))?.[1];
  if (keychain === undefined) throw new Error('this Mac has no keychain');
  await inFolder(async (folder) => {
    const own = await password();
    const programs = ['codesign', 'productbuild'].flatMap((one) => ['-T', `/usr/bin/${one}`]);
    const from = ['import', await bundled(folder), '-k', keychain, '-f', 'pkcs12', '-P', own];
    try {
      await security([...from, ...programs], [own]);
    } catch (error) {
      if (!String(error).includes('already exists')) throw error;
      // The key is there from an earlier one, so only this is new
      const file = join(folder, 'new.cer');
      await writeFile(file, certificate.raw);
      const added = await ran('security', ['import', file, '-k', keychain]);
      if (added.code !== 0 && !added.error.includes('already exists'))
        throw new Error(`the keychain did not take ${path}:\n${added.error}`, { cause: error });
    }
  });
}

/** Of App Store Connect. `notarytool` asks Apple whether it is good before it keeps it. */
async function takeNotaryKey(path: string, issuer: string | undefined): Promise<void> {
  const id = read(KeyId, /^AuthKey_(.+)\.p8$/u.exec(basename(path))?.[1]);
  if (id === undefined)
    throw new Error(`${path} has to be called as Apple called it: AuthKey_ABCDE12345.p8`);
  const from = read(IssuerId, issuer);
  if (from === undefined)
    throw new Error(
      '--issuer is missing or wrong: the Issuer ID stands above the keys in App Store Connect, and has 36 letters',
    );
  const written = await readFile(path);
  try {
    createPrivateKey(written);
  } catch (error) {
    throw new Error(`${path} is no key`, { cause: error });
  }
  const given = ['--key', path, '--key-id', id, '--issuer', from];
  await run('xcrun', 'notarytool', 'store-credentials', PROFILE, ...given);
  await mkdir(HOME, { recursive: true, mode: 0o700 });
  // As Apple wrote it, to the letter: `notarytool` is particular about the form
  const letters = written.toString('hex');
  await security(['add-generic-password', '-U', ...NOTARY_KEY, '-w', letters], [letters]);
  await writeFile(NOTARY, JSON.stringify({ id, issuer: from }));
}

export const take = (path: string, { issuer }: Told): Promise<void> => {
  const ending = extname(path).toLowerCase();
  if (ending === '.cer') return takeCertificate(path);
  if (ending === '.p8') return takeNotaryKey(path, issuer);
  return Promise.reject(
    new Error(`${path} is neither a certificate (.cer) nor a key of App Store Connect (.p8)`),
  );
};

/** What `--sign` reads on a server. `gh` reads each from us, so that it is in no list of programs. */
export async function giveToGitHub(repository: string): Promise<string[]> {
  if (!/^[\w.-]+\/[\w.-]+$/u.test(repository) || repository.startsWith('-'))
    throw new Error(`--github is to be like owner/name, and not ${repository}`);
  const notary = readJson(Notary, await readFile(NOTARY, 'utf8').catch(() => ''));
  if (!(await exists(FILES['Developer ID Application'])) || notary === undefined)
    throw new Error(
      'only what this command has taken itself can be given to GitHub: the .cer of its own request, and the .p8. A certificate that Xcode made has to be exported by hand: https://aozame-io.github.io/okeru/webview/signing#on-github-actions',
    );
  const own = await password();
  const bundle = await inFolder(async (folder) => readFile(await bundled(folder)));
  const key = await kept(NOTARY_KEY);
  if (key === undefined)
    throw new Error('the key for notarizing is no longer in the keychain. Give the .p8 again');
  const secrets = {
    OKERU_APPLE_CERTIFICATE: bundle.toString('base64'),
    OKERU_APPLE_CERTIFICATE_PASSWORD: own,
    OKERU_APPLE_KEY: Buffer.from(key, 'hex').toString(),
    OKERU_APPLE_KEY_ID: notary.id,
    OKERU_APPLE_ISSUER_ID: notary.issuer,
  };
  await Promise.all(
    Object.entries(secrets).map(async ([name, input]) => {
      const { code, error } = await ran('gh', ['secret', 'set', name, '--repo', repository], {
        input,
      });
      if (code !== 0) throw new Error(`gh did not take ${name}:\n${error}`);
    }),
  );
  return Object.keys(secrets);
}

/** When it ends, where we have it. */
export async function endOf(kind: Kind): Promise<Date | undefined> {
  if (!(await exists(FILES[kind]))) return undefined;
  const { validTo } = await certificateIn(FILES[kind]);
  return new Date(validTo);
}
