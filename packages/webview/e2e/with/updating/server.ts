/** A real server with https, for ../update.ts. This computer is told to trust its certificate for as long as the test takes. */
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { removed } from '../../../src/test/copy';

const { platform } = process;
const own = await mkdtemp(join(tmpdir(), 'okeru-update-'));
/** The folder that it gives out. */
export const site = join(own, 'site');
const [key, certificate] = [join(own, 'key.pem'), join(own, 'certificate.pem')];
const asked = ['-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=okeru-test'];
const forLocal = ['-addext', 'subjectAltName=DNS:localhost'];
await Bun.$`openssl req -x509 ${asked} ${forLocal} -keyout ${key} -out ${certificate}`
  .env({ ...process.env, MSYS_NO_PATHCONV: '1' })
  .quiet();
/** The names of the files that somebody asked for. */
export const got: string[] = [];
const files = Bun.serve({
  port: 0,
  tls: { key: Bun.file(key), cert: Bun.file(certificate) },
  async fetch({ url }) {
    const name = basename(new URL(url).pathname);
    got.push(name);
    const file = Bun.file(join(site, name));
    return (await file.exists()) ? new Response(file) : new Response(null, { status: 404 });
  },
});
export const from = `https://localhost:${String(files.port)}/app`;
/** How this computer comes to trust it, and forgets it. */
async function trust(): Promise<() => Promise<unknown>> {
  if (platform === 'darwin') {
    // For the app that has opened itself, which is no child of this test
    await Bun.$`launchctl setenv CURL_CA_BUNDLE ${certificate}`;
    return () => Bun.$`launchctl unsetenv CURL_CA_BUNDLE`;
  }
  if (platform !== 'win32') return () => Promise.resolve();
  const cert = await Bun.$`certutil -f -addstore Root ${certificate}`.nothrow().quiet();
  if (cert.exitCode !== 0) throw new Error(cert.stdout.toString());
  return () => Bun.$`certutil -delstore Root okeru-test`.nothrow().quiet();
}
const forget = await trust();
// `curl` of the other systems is told by this
if (platform !== 'win32') process.env['CURL_CA_BUNDLE'] = certificate;
/** As somebody puts a release onto a server. */
export async function publish(release: string): Promise<void> {
  await removed(site);
  const all = await Array.fromAsync(new Bun.Glob('*').scan(release));
  await Promise.all(all.map((name) => Bun.write(join(site, name), Bun.file(join(release, name)))));
}
/** The file that tells of the newest version. */
export const told = async (): Promise<string> => {
  const names = await Array.fromAsync(new Bun.Glob('update-*.json').scan(site));
  return join(site, names[0] ?? '');
};

export async function end(): Promise<void> {
  await forget();
  await files.stop(true);
  await removed(own);
}
