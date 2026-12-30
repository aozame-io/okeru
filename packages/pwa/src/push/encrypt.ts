/** Encrypts a message so that only the browser it is for can read it, and not the push service (RFC 8291, RFC 8188). */
import { type Bytes, encode, joined } from './bytes';
import { pointOf } from './key';

/** What one browser gave to be reached: its public key, and a secret. */
export type Reader = { open: Bytes; secret: Bytes };
/** Both are new for every message. A test gives those of the RFC. */
export type Fresh = { pair: { publicKey: CryptoKey; privateKey: CryptoKey }; salt: Bytes };

const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
/** The size of a record, of which there is only one. Services take no more than this in all. */
const RECORD = 4096;
const HEADER = 86;
const TAG = 16;
/** So many bytes fit into a message. One more ends it. */
export const MOST = RECORD - HEADER - TAG - 1;

const fresh = async (): Promise<Fresh> => ({
  pair: await crypto.subtle.generateKey(CURVE, true, ['deriveBits']),
  salt: crypto.getRandomValues(new Uint8Array(16)),
});

async function derive(from: Bytes, salt: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', from, 'HKDF', false, ['deriveBits']);
  const how = { name: 'HKDF', hash: 'SHA-256', salt, info };
  return new Uint8Array(await crypto.subtle.deriveBits(how, key, length * 8));
}

export async function encrypt(
  message: Bytes,
  { open, secret }: Reader,
  given?: Fresh,
): Promise<Bytes> {
  const { pair, salt } = given ?? (await fresh());
  const reader = await crypto.subtle.importKey('jwk', pointOf(open), CURVE, false, []);
  const own = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: reader }, pair.privateKey, 256),
  );
  const mixed = await derive(shared, secret, joined(encode('WebPush: info\0'), open, own), 32);
  const [key, nonce] = await Promise.all([
    derive(mixed, salt, encode('Content-Encoding: aes128gcm\0'), 16),
    derive(mixed, salt, encode('Content-Encoding: nonce\0'), 12),
  ]);
  const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  // The 2 says that this record is the last
  const closed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    aes,
    joined(message, Uint8Array.of(2)),
  );
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, RECORD);
  return joined(salt, size, Uint8Array.of(own.length), own, new Uint8Array(closed));
}
