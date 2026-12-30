/** What is secret comes from the environment, and from nowhere else. It is never in a message. */
import { type InferOutput, pipe, regex, transform } from 'valibot';

import { read } from '../../../core/src/model/read';
import { text } from '../../../core/src/model/text';

/** One line, since it is given on to programs that read lines. */
export const Password = pipe(
  text('Password', { min: 1, max: 1000 }),
  regex(/^[^\r\n\0]*$/u, 'it has to be one line'),
);
export type Password = InferOutput<typeof Password>;

/** A file with a certificate and its key, as base64. Many tools put line ends into that. */
const Certificate = pipe(
  text('Certificate', { min: 1, max: 1_000_000 }),
  transform((written) => written.replaceAll(/\s/gu, '')),
  regex(/^[\d+/=A-Za-z]+$/u, 'it has to be base64'),
  transform((written) => Buffer.from(written, 'base64')),
);

const PrivateKey = pipe(
  text('PrivateKey', { min: 1, max: 20_000 }),
  regex(/^\s*-----BEGIN PRIVATE KEY-----[^]+-----END PRIVATE KEY-----\s*$/u, 'it is no key'),
);
export const KeyId = pipe(
  text('KeyId', { min: 1, max: 100 }),
  regex(/^[\dA-Z]{10,}$/u, 'it has to be like ABCDE12345'),
);
export const IssuerId = pipe(
  text('IssuerId', { min: 1, max: 100 }),
  regex(/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu, 'it has to be like 12345678-90ab-…'),
);

/** An unknown secret is empty on GitHub, and not missing. */
const said = (name: string): string | undefined => {
  const value = process.env[name];
  return value === undefined || value.trim() === '' ? undefined : value;
};
const wrong = (name: string, what: string): Error => new Error(`${name} is wrong: ${what}`);

export type Pkcs12 = { bytes: Uint8Array; password: Password | '' };

/** `system`: `APPLE` or `WINDOWS`. */
export function certificateFor(system: 'APPLE' | 'WINDOWS'): Pkcs12 | undefined {
  const name = `OKERU_${system}_CERTIFICATE`;
  const written = said(name);
  if (written === undefined) return undefined;
  const bytes = read(Certificate, written);
  if (bytes === undefined)
    throw wrong(name, 'it has to be the .p12 or .pfx file, written as base64');
  const given = said(`${name}_PASSWORD`);
  const password = given === undefined ? '' : read(Password, given);
  if (password === undefined) throw wrong(`${name}_PASSWORD`, 'it has to be one line');
  return { bytes, password };
}

export type NotaryKey = {
  key: InferOutput<typeof PrivateKey>;
  id: InferOutput<typeof KeyId>;
  issuer: InferOutput<typeof IssuerId>;
};

/** A key of App Store Connect, all of it or nothing. */
export function notaryKey(): NotaryKey | undefined {
  const names = {
    key: 'OKERU_APPLE_KEY',
    id: 'OKERU_APPLE_KEY_ID',
    issuer: 'OKERU_APPLE_ISSUER_ID',
  };
  const given = Object.values(names).filter((name) => said(name) !== undefined);
  if (given.length === 0) return undefined;
  const missing = Object.values(names).filter((name) => said(name) === undefined);
  if (missing.length > 0)
    throw new Error(`${given.join(' and ')} is there, but ${missing.join(' and ')} is not`);
  const key = read(PrivateKey, said(names.key));
  const id = read(KeyId, said(names.id)?.trim());
  const issuer = read(IssuerId, said(names.issuer)?.trim());
  if (key === undefined)
    throw wrong(names.key, 'it has to be all that is in the file AuthKey_….p8');
  if (id === undefined) throw wrong(names.id, 'it has to be like ABCDE12345');
  if (issuer === undefined)
    throw wrong(names.issuer, 'it stands above the keys in App Store Connect, and has 36 letters');
  return { key, id, issuer };
}
