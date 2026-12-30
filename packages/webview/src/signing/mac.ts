/** Signs an app and its installer for other Macs, and has Apple look at them. */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { array, object, optional, picklist } from 'valibot';

import { readJson } from '../../../core/src/model/read';
import { text } from '../../../core/src/model/text';
import { type Ran, ran } from '../../../core/src/ran';
import { helperOf } from '../about';
import { entitlementsFor } from '../macApp';
import type { About } from '../model/about';
import { type SignSettings, tell } from '../model/options';
import { again, run } from '../run';
import { identities, type Identity, type Kind, withKeychain } from './keychain';
import { certificateFor, notaryKey } from './secrets';

/** What `okeru-webview signing` keeps the key for notarizing under. */
export const PROFILE = 'okeru';

type Signed = Pick<About, 'allow' | 'helper' | 'program'>;
export type MacSigner = {
  readonly signApp: (app: string, about: Signed) => Promise<void>;
  /** For `productbuild`, which signs what it makes. */
  readonly forPkg: readonly string[];
  readonly signDisk: (path: string) => Promise<void>;
  readonly notarize: (path: string) => Promise<void>;
};

/** The only one that it can be, or an error that says what to do. */
export function chosen(found: readonly Identity[], kind: Kind, team?: string): Identity {
  const fitting = found.filter((one) => one.kind === kind && (team ?? one.team) === one.team);
  const [first] = fitting;
  if (first === undefined) {
    const whose = team === undefined ? '' : ` of the team ${team}`;
    throw new Error(
      `there is no certificate "${kind}"${whose} that can be used. Run: okeru-webview signing`,
    );
  }
  const others = new Set(fitting.map((one) => one.name.replace(`${kind}: `, '')));
  if (new Set(fitting.map((one) => one.team)).size > 1)
    throw new Error(
      `there are certificates of several teams: ${[...others].join(', ')}. Say which one: sign: { mac: { team: '${first.team}' } }`,
    );
  // One that was renewed has the same name, and either will do
  return first;
}

type Settings = NonNullable<SignSettings['mac']>;

/** `isPkg`: whether a `.pkg` is made, which takes a certificate of its own. */
export async function withMacSigner<T>(
  isPkg: boolean,
  settings: Settings | undefined,
  task: (signer: MacSigner) => Promise<T>,
): Promise<T> {
  const { team, profile, notarize = true } = settings ?? {};
  const given = certificateFor('APPLE');
  const folder = await mkdtemp(join(tmpdir(), 'okeru-signing-'));
  const work = async (...keychain: readonly string[]): Promise<T> => {
    const found = await identities(...keychain);
    const app = chosen(found, 'Developer ID Application', team);
    const pkg = isPkg ? chosen(found, 'Developer ID Installer', app.team) : undefined;
    const from = keychain.flatMap((path) => ['--keychain', path]);
    const sign = ['--force', '--timestamp', '--sign', app.hash, ...from];
    const key = notarize ? await notaryIn(folder, profile) : undefined;
    return task({
      async signApp(path, about) {
        const entitlements = join(folder, 'entitlements.plist');
        await writeFile(entitlements, entitlementsFor(about));
        const strict = [...sign, '--options', 'runtime'];
        // The signature of the app holds that of the helper. What the helper may do is up to whoever built it
        if (about.helper !== undefined) {
          const helper = join(path, 'Contents/MacOS', helperOf(about.program));
          await run('codesign', ...strict, '--preserve-metadata=entitlements', helper);
        }
        await run('codesign', ...strict, '--entitlements', entitlements, path);
        await run('codesign', '--verify', '--strict', '--deep', path);
      },
      forPkg: pkg === undefined ? [] : ['--sign', pkg.name, ...from, '--timestamp'],
      async signDisk(path) {
        await run('codesign', ...sign, path);
      },
      async notarize(path) {
        if (key !== undefined) await notarized(path, key);
      },
    });
  };
  try {
    return await (given === undefined ? work() : withKeychain(given, work));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** How `notarytool` is told who asks. Apple is asked at once, for a key that is no longer good is better known before the work. */
async function notaryIn(folder: string, profile: string = PROFILE): Promise<readonly string[]> {
  const own = notaryKey();
  const file = join(folder, 'key.p8');
  if (own !== undefined) await writeFile(file, own.key, { mode: 0o600 });
  const key =
    own === undefined
      ? ['--keychain-profile', profile]
      : ['--key', file, '--key-id', own.id, '--issuer', own.issuer];
  const { code, out, error } = await ran('xcrun', ['notarytool', 'history', ...key]);
  if (code === 0) return key;
  const why = `${out}\n${error}`.trim() || `notarytool ended (${String(code)})`;
  throw new Error(
    own === undefined
      ? `Apple cannot be asked to notarize with the key "${profile}" of the keychain. Run: okeru-webview signing\n${why}`
      : `Apple does not take the key of OKERU_APPLE_KEY:\n${why}`,
  );
}

const said = <const Name extends string>(name: Name) => text(name, { min: 0, max: 100_000 });
const Sent = object({ id: text('SubmissionId', { min: 1, max: 100 }) });
const Answer = object({ status: said('Status') });
const Log = object({
  statusSummary: optional(said('Summary')),
  issues: optional(
    array(
      object({
        severity: picklist(['error', 'warning']),
        message: said('Message'),
        path: optional(said('IssuePath')),
      }),
    ),
  ),
});

async function notarized(path: string, key: readonly string[]): Promise<void> {
  const ask = (...args: readonly string[]): Promise<Ran> =>
    ran('xcrun', ['notarytool', ...args, ...key, '--output-format', 'json']);
  const upload = await ask('submit', path);
  const sent = readJson(Sent, upload.out);
  if (sent === undefined)
    throw new Error(`Apple did not take ${path}:\n${upload.out}\n${upload.error}`);
  tell(`Apple looks at ${path} now (${sent.id}). Mostly this takes some minutes`);
  const waited = await ask('wait', sent.id);
  const answer = readJson(Answer, waited.out);
  if (answer === undefined)
    throw new Error(`Apple gave no answer about ${sent.id}:\n${waited.out}\n${waited.error}`);
  if (answer.status !== 'Accepted') {
    const { out } = await ran('xcrun', ['notarytool', 'log', sent.id, ...key]);
    throw new Error(`Apple did not notarize ${path} (${answer.status}):\n${reasonsIn(out)}`);
  }
  // The answer is not everywhere at once
  await again(10, () => run('xcrun', 'stapler', 'staple', path));
}

/** What is wrong and where, or the whole log when it is another one than we know. */
export function reasonsIn(log: string): string {
  const { issues = [], statusSummary } = readJson(Log, log) ?? {};
  const lines = issues.map(({ message, path }) => `- ${path ?? ''}: ${message}`);
  return lines.length === 0 ? (statusSummary ?? log) : lines.join('\n');
}
