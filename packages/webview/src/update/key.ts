/** The key that newer versions are signed with. Whoever has it can put any program on the computers of all who use the app. */
import { createPrivateKey, createPublicKey, generateKeyPair, type KeyObject } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

import { parse } from 'valibot';

import type { AppId } from '../../../core/src/model/app';
import { PublicKey } from '../model/update';

const generated = promisify(generateKeyPair);

/** What is in the file of the key, for a computer that has no such file, such as one of a CI. */
const KEY = 'OKERU_UPDATE_KEY';
const PASSWORD = 'OKERU_UPDATE_KEY_PASSWORD';

/** A secret that GitHub does not have is there, and empty. */
const passwordOf = (): string | undefined => {
  const password = process.env[PASSWORD];
  return password === '' ? undefined : password;
};
/** Not in the folder of the app, where it would soon be in the repository, too. */
const placeOf = (id: AppId): string => join(homedir(), '.okeru', `${id}.pem`);

function read(pem: string, where: string): KeyObject {
  const passphrase = passwordOf();
  let key: KeyObject;
  try {
    key = createPrivateKey({
      key: pem,
      format: 'pem',
      ...(passphrase === undefined ? {} : { passphrase }),
    });
  } catch {
    // What went wrong could have a part of the key in it
    throw new Error(
      `the key in ${where} cannot be read. If it has a password, ${PASSWORD} has to say it`,
    );
  }
  if (key.asymmetricKeyType !== 'ed25519')
    throw new Error(`${where} has a key of another kind. Make one with: okeru-webview update-key`);
  return key;
}
/** As the app has it. */
export function publicPartOf(key: KeyObject): PublicKey {
  const { x = '' } = createPublicKey(key).export({ format: 'jwk' });
  return parse(PublicKey, Buffer.from(x, 'base64url').toString('hex'));
}

/** The one of this app, or nothing where there is none. */
async function find(id: AppId): Promise<KeyObject | undefined> {
  const given = process.env[KEY];
  if (given !== undefined && given !== '') return read(given, KEY);
  const place = placeOf(id);
  const pem = await readFile(place, 'utf8').catch((error: unknown) => {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
    throw error;
  });
  return pem === undefined ? undefined : read(pem, place);
}
export async function keyFor(id: AppId, wanted: PublicKey): Promise<KeyObject> {
  const key = await find(id);
  if (key === undefined)
    throw new Error(
      `the app says where its newer versions are, and the key to sign this one is not here. It is looked for in ${KEY} and in ${placeOf(id)}. The first time, make it with: okeru-webview update-key`,
    );
  if (publicPartOf(key) !== wanted)
    throw new Error(
      'the key to sign this version does not belong to `update.publicKey`. The apps that people have would not take it',
    );
  return key;
}

/** Makes the key when there is none, and says what to do with it. It never shows the secret part. */
export async function prepareKey(id: AppId): Promise<string> {
  const place = placeOf(id);
  let key = await find(id);
  if (key === undefined) {
    const passphrase = passwordOf();
    const { privateKey: made } = await generated('ed25519');
    const pem = made.export({
      type: 'pkcs8',
      format: 'pem',
      ...(passphrase === undefined ? {} : { cipher: 'aes-256-cbc', passphrase }),
    });
    await mkdir(dirname(place), { recursive: true, mode: 0o700 });
    // `wx`: a key that is there is never written over
    await writeFile(place, pem, { mode: 0o600, flag: 'wx' });
    key = made;
  }
  return `update: {
  from: 'https://…', // the folder where you put newer versions
  publicKey: '${publicPartOf(key)}',
}

Write this into \`webview\` of okeru.config.ts. In okeru.config.toml it is, under [webview]:

update = { from = 'https://…', publicKey = '${publicPartOf(key)}' }

The secret key is ${process.env[KEY] === undefined ? `in ${place}` : `the one of ${KEY}`}.
Keep a copy of it in a safe place, and give it to nobody. Without it, the apps that people have
can never be updated again. For a CI, put what is in the file into the secret ${KEY}.`;
}
