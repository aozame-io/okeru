/** The key of the server (VAPID, RFC 8292). One text holds both halves, `public.private`, so there is one thing to keep. */
import type { Brand } from 'valibot';

import { type Bytes, encode, fromText, joined, toText } from './bytes';

type PublicKey = string & Brand<'PublicKey'>;
export type ServerKey = { readonly publicKey: PublicKey; readonly signing: CryptoKey };

/** What the secret is called, in the environment and in the files beside the app. */
export const KEY_NAME = 'OKERU_PUSH_KEY';

const CURVE = { name: 'ECDSA', namedCurve: 'P-256' };
/** The first byte of a public key that is written out in full. */
const WHOLE = 4;
const HALF = 32;
export const PUBLIC_LENGTH = 1 + 2 * HALF;
/** Push services take no token that is good for more than a day. */
const HOURS = 12;

/** The parts of a public key as a JSON Web Key has them. */
export const pointOf = (key: Bytes): { kty: string; crv: string; x: string; y: string } => ({
  kty: 'EC',
  crv: 'P-256',
  x: toText(key.slice(1, 1 + HALF)),
  y: toText(key.slice(1 + HALF)),
});

export async function makeKey(): Promise<string> {
  const { publicKey, privateKey } = await crypto.subtle.generateKey(CURVE, true, [
    'sign',
    'verify',
  ]);
  const [open, { d = '' }] = await Promise.all([
    crypto.subtle.exportKey('raw', publicKey),
    crypto.subtle.exportKey('jwk', privateKey),
  ]);
  return `${toText(new Uint8Array(open))}.${d}`;
}

/** Says what is wrong with it, and never what is in it. */
export async function readKey(text: string | undefined): Promise<ServerKey> {
  if (text === undefined || text === '') {
    throw new Error(
      `okeru: there is no key to push with. Make one with \`okeru push-key\`, and give it as \`key\`, such as process.env.${KEY_NAME}`,
    );
  }
  const [first = '', d = '', ...more] = text.trim().split('.');
  const open = fromText(first, PUBLIC_LENGTH);
  if (open?.[0] !== WHOLE || fromText(d, HALF) === undefined || more.length > 0) {
    throw new Error(
      `okeru: the key to push with is not one of \`okeru push-key\`. It is the public key, a dot, and the private key`,
    );
  }
  try {
    const signing = await crypto.subtle.importKey('jwk', { ...pointOf(open), d }, CURVE, false, [
      'sign',
    ]);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it was looked at above
    return { publicKey: toText(open) as PublicKey, signing };
  } catch (error) {
    throw new Error('okeru: the two halves of the key to push with do not belong together', {
      cause: error,
    });
  }
}

const part = (value: object): string => toText(encode(JSON.stringify(value)));

/** Says to the push service who sends. */
export async function tokenFor(
  { publicKey, signing }: ServerKey,
  service: string,
  site: string,
): Promise<string> {
  const said = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({
    aud: service,
    exp: Math.floor(Date.now() / 1000) + HOURS * 3600,
    sub: site,
  })}`;
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signing,
    encode(said),
  );
  return `vapid t=${said}.${toText(joined(new Uint8Array(signature)))}, k=${publicKey}`;
}
