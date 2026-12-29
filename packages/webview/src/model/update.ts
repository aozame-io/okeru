/** What an app says of its newer versions, and what is told of the newest one. The window reads both (`host/src/update.rs`). */
import { type InferOutput, object, pipe, regex, strictObject, transform } from 'valibot';

import { checked } from '../../../pwa/src/model/read';
import { amount, text } from '../../../pwa/src/model/text';
import type { Cpu } from '../about';
import { AppId, Version } from './names';

/** The public half of a key of Ed25519. */
export const PublicKey = pipe(
  text('PublicKey', { min: 1, max: 1000 }),
  regex(/^[\da-f]{64}$/u, 'it is no public key. Take what this says: okeru-webview update-key'),
);
export type PublicKey = InferOutput<typeof PublicKey>;
const Signature = pipe(
  text('Signature', { min: 128, max: 128 }),
  regex(/^[\da-f]+$/u, 'it is no signature'),
);

/** The folder on a server that newer versions are in, without a slash at its end. */
const UpdateFolder = pipe(
  text('UpdateFolder', { min: 1, max: 2000 }),
  regex(
    /^https:\/\/[^\s/?#]+[^\s?#]*$/u,
    ({ input }) =>
      `it has to be a folder that begins with https://, such as https://example.com/app, and is ${input}`,
  ),
  transform((address) => address.replace(/\/+$/u, '')),
  text('UpdateFolder', { min: 9, max: 2000 }),
);
/** No server writes these letters in another way. The releases of GitHub change most others. */
export const UpdateFile = pipe(
  text('UpdateFile', { min: 1, max: 250 }),
  regex(/^[\dA-Za-z][\w.-]*$/u, ({ input }) => `${input} is no name for the file of an update`),
);
export type UpdateFile = InferOutput<typeof UpdateFile>;

/** What `pack` is told. Strict: whoever writes the secret key into it is to hear that it does not belong there. */
export const UpdateSettings = strictObject({ from: UpdateFolder, publicKey: PublicKey });
/** What the app has of it. `file` tells of the newest version for this kind of computer. */
export const UpdateSource = object({ ...UpdateSettings.entries, file: UpdateFile });

/** One that can be compared with others: https://semver.org */
const Ordered = pipe(
  Version,
  regex(
    /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*))*)?(?:\+[\dA-Za-z.-]+)?$/u,
    ({ input }) => `an app with \`update\` needs a version such as 1.2.3, and not ${input}`,
  ),
);
export const Release = object({
  id: AppId,
  /** The name of the file that tells of it. */
  for: UpdateFile,
  version: Ordered,
  file: UpdateFile,
  /** Of the file, in bytes. */
  size: amount('FileSize', { min: 1, max: 2 ** 40, whole: true }),
  signature: Signature,
});
/** `signed` is a `Release`, as the text that was signed. */
export const Told = object({
  signed: text('SignedText', { min: 2, max: 10_000 }),
  signature: Signature,
});

/** Throws for a version that cannot be compared. The app could never know which one is newer. */
export function orderedOf(version: string): void {
  const found = checked(Ordered, version);
  if ('wrong' in found) throw new Error(found.wrong);
}

/** The file that tells of the newest version for a computer like this one. `mac`: the only kind of Mac that the app is for. */
export function updateFileFor(mac: Cpu | undefined): string {
  const { platform, arch } = process;
  // There is one window for every Windows
  if (platform === 'win32') return 'update-windows.json';
  if (platform === 'darwin')
    // An app for Intel alone is not to be given one that it cannot open
    return mac === 'x64' ? 'update-macos-x64.json' : 'update-macos.json';
  return `update-${platform}-${arch}.json`;
}
