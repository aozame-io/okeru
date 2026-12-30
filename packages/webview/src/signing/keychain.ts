/** The keychain of a Mac, by `security`. What is secret goes to it as a line that it reads, so that no list of programs shows it. */
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ran } from '../../../core/src/ran';
import { run } from '../run';
import type { Pkcs12 } from './secrets';

export type Kind = 'Developer ID Application' | 'Developer ID Installer';
export type Identity = { hash: string; name: string; kind: Kind; team: string };

const quoted = (word: string): string =>
  `"${word.replaceAll('\\', String.raw`\\`).replaceAll('"', String.raw`\"`)}"`;

/** `secrets`: words that no message may have. */
export async function security(
  words: readonly string[],
  secrets: readonly string[] = [],
): Promise<string> {
  const { code, out, error } = await ran('security', ['-i'], {
    input: `${words.map((word) => quoted(word)).join(' ')}\n`,
  });
  // Asked line by line, it may end well after a line that failed, and says so only in words
  if (code !== 0 || /^security: /mu.test(error)) {
    const said = secrets
      .filter((secret) => secret !== '')
      .reduce((text, secret) => text.replaceAll(secret, '…'), `${out}\n${error}`.trim());
    throw new Error(`security ${words[0] ?? ''} failed (${String(code)}):\n${said}`);
  }
  return out;
}

/** Those that Apple gave out for apps outside of its store, and that can be used today. */
export function identitiesIn(listed: string): Identity[] {
  const lines =
    /^\s*\d+\) ([\dA-F]{40}) "((Developer ID (?:Application|Installer)): .*\(([\dA-Z]{10})\))"$/gmu;
  return Array.from(listed.matchAll(lines), ([, hash = '', name = '', kind, team = '']) => ({
    hash,
    name,
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the pattern has no other
    kind: kind as Kind,
    team,
  }));
}
/** `keychain`: only of that one. */
export const identities = async (...keychain: readonly string[]): Promise<Identity[]> =>
  identitiesIn(await run('security', 'find-identity', '-v', ...keychain));

const pathsIn = (listed: string): string[] =>
  Array.from(listed.matchAll(/^\s*"(.+)"\s*$/gmu), ([, path = '']) => path);

/** Puts a certificate into a keychain of its own, which goes away again. */
export async function withKeychain<T>(
  { bytes, password }: Pkcs12,
  task: (keychain: string) => Promise<T>,
): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), 'okeru-keychain-'));
  const keychain = join(folder, 'okeru.keychain-db');
  const own = randomBytes(24).toString('hex');
  const file = join(folder, 'certificate.p12');
  // Programs find a certificate only in the keychains of this list
  const before = pathsIn(await run('security', 'list-keychains', '-d', 'user'));
  try {
    await security(['create-keychain', '-p', own, keychain], [own]);
    // Without a time, so that it does not lock while Apple looks at the app
    await run('security', 'set-keychain-settings', keychain);
    await security(['unlock-keychain', '-p', own, keychain], [own]);
    await writeFile(file, bytes, { mode: 0o600 });
    const programs = ['codesign', 'productbuild'].flatMap((name) => ['-T', `/usr/bin/${name}`]);
    const from = ['import', file, '-k', keychain, '-f', 'pkcs12', '-P', password, ...programs];
    try {
      await security(from, [password]);
    } catch (error) {
      throw new Error(
        `the certificate cannot be read. Look at the password (OKERU_APPLE_CERTIFICATE_PASSWORD). ${error instanceof Error ? error.message : ''}`,
        { cause: error },
      );
    }
    // Otherwise the Mac asks the person, and on a server there is none
    const parts = ['-S', 'apple-tool:,apple:,codesign:', '-s', '-k', own];
    await security(['set-key-partition-list', ...parts, keychain], [own]);
    await run('security', 'list-keychains', '-d', 'user', '-s', keychain, ...before);
    return await task(keychain);
  } finally {
    await run('security', 'list-keychains', '-d', 'user', '-s', ...before);
    await ran('security', ['delete-keychain', keychain]);
    await rm(folder, { recursive: true, force: true });
  }
}
