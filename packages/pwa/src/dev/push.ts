/**
 * Notifications while developing. The development server of Vite answers `startPush()` when the app has no server of its own
 * that does, and `okeru push` sends to the browsers it has seen.
 */
import { spawn } from 'node:child_process';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { text as bodyOf } from 'node:stream/consumers';

import { exists } from '../../../core/src/folder';
import { usualEnv } from '../../../core/src/rust/cargo';
import { isText, tableIn, tableOf } from '../../../core/src/shape';
import { createPush, type PushDevice, type PushQueue, type WaitingNotice } from '../push';
import { deviceIn } from '../push/device';
import { KEY_NAME, makeKey } from '../push/key';

/** The part of a request of Node this uses. */
export type DevRequest = {
  url?: string | undefined;
  /** As it came. Vite turns an address without a file into the first page. */
  originalUrl?: string | undefined;
  method?: string | undefined;
  headers: { host?: string | undefined; 'content-type'?: string | undefined };
  [Symbol.asyncIterator]: () => AsyncIterator<unknown>;
};

const ADDRESS = '/okeru-push';
/** Where secrets are kept while developing. Wrangler reads the first, and Bun, Next.js and others the rest. */
const FILES = ['.dev.vars', '.env.local', '.env'] as const;
const OTHERWISE = '.env.local';
const LINE = new RegExp(`^\\s*(?:export\\s+)?${KEY_NAME}\\s*=\\s*["']?([\\w.-]+)`, 'mu');

/** Empty for a file that is not there. */
async function textIn(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return '';
  }
}

async function findKey(root: string): Promise<{ key: string; file: string } | undefined> {
  const { [KEY_NAME]: given } = process.env;
  if (given !== undefined && given !== '') return { key: given, file: 'the environment' };
  const all = await Promise.all(
    FILES.map(async (file) => {
      const key = LINE.exec(await textIn(join(root, file)))?.[1];
      return key === undefined ? [] : [{ file, key }];
    }),
  );
  return all.flat()[0];
}

/** Whether git says yes. Without git, or outside a repository, it does not. */
const git = (root: string, ...words: readonly string[]): Promise<boolean> =>
  new Promise((resolve) => {
    // A hook of git says which repository it is, whatever the folder
    const env = { ...usualEnv(), GIT_DIR: undefined, GIT_WORK_TREE: undefined };
    const child = spawn('git', words, { cwd: root, env, stdio: 'ignore' });
    child.once('error', () => {
      resolve(false);
    });
    child.once('exit', (code) => {
      resolve(code === 0);
    });
  });

const inNewLine = (before: string, line: string): string =>
  `${before === '' || before.endsWith('\n') ? '' : '\n'}${line}\n`;

/** `okeru push-key` */
export async function writeKey(root: string): Promise<string> {
  const before = await findKey(root);
  if (before !== undefined) {
    return `okeru: there is a key already, ${KEY_NAME} in ${before.file}. It stays, since a new one would end every sign-up`;
  }
  const looked = await Promise.all(
    FILES.map(async (name) => {
      const free =
        (await exists(join(root, name))) && !(await git(root, 'ls-files', '--error-unmatch', name));
      return free ? [name] : [];
    }),
  );
  const file = looked.flat()[0] ?? OTHERWISE;
  if (await git(root, 'ls-files', '--error-unmatch', file)) {
    throw new Error(
      `okeru: ${file} is in git, where a secret does not belong. Take it out with \`git rm --cached ${file}\`, and try again`,
    );
  }
  const inGit = await git(root, 'rev-parse', '--is-inside-work-tree');
  const open = inGit && !(await git(root, 'check-ignore', '--quiet', file));
  // Before the secret is there
  if (open) {
    const ignored = join(root, '.gitignore');
    await appendFile(ignored, inNewLine(await textIn(ignored), file));
  }
  const path = join(root, file);
  const key = await makeKey();
  await appendFile(path, inNewLine(await textIn(path), `${KEY_NAME}=${key}`), { mode: 0o600 });
  return `okeru: made a key for notifications, ${KEY_NAME} in ${file}${open ? `. ${file} is in .gitignore now` : ''}
Give it to the server that runs the app too, as the secret or environment variable ${KEY_NAME}. Its value is what stands after the =
  Cloudflare Workers: bunx wrangler secret put ${KEY_NAME}`;
}

/** The key is one only for here, until the app has its own. Vite would start again if it were in .env. */
type Seen = { site: string; devices: PushDevice[]; waiting: WaitingNotice[]; key?: string };
const fileOf = (root: string): string => join(root, 'node_modules/.cache/okeru/push.json');

async function seenIn(root: string): Promise<Seen> {
  const { site, devices, waiting, key } = tableIn(await textIn(fileOf(root)));
  return {
    site: isText(site) ? site : 'http://localhost',
    devices: Array.isArray(devices)
      ? devices.flatMap((one: unknown) => {
          const device = deviceIn(one);
          return device === undefined ? [] : [device];
        })
      : [],
    waiting: Array.isArray(waiting)
      ? waiting.flatMap((one: unknown) => {
          const { id, endpoint, text } = tableOf(one);
          return isText(id) && isText(endpoint) && isText(text) ? [{ id, endpoint, text }] : [];
        })
      : [],
    ...(isText(key) ? { key } : {}),
  };
}
async function keepSeen(root: string, change: Partial<Seen>): Promise<void> {
  const file = fileOf(root);
  await mkdir(join(file, '..'), { recursive: true });
  const all = JSON.stringify({ ...(await seenIn(root)), ...change });
  await writeFile(file, all, { mode: 0o600 });
}
/** For a window that `okeru-webview dev` opened. `okeru push` runs beside the server, so both of them look into the file. */
const queueIn = (root: string): PushQueue => ({
  async add(notice) {
    const { waiting } = await seenIn(root);
    await keepSeen(root, { waiting: [...waiting, notice] });
  },
  async all(endpoint) {
    const { waiting } = await seenIn(root);
    return waiting.filter((one) => one.endpoint === endpoint);
  },
  async remove(ids) {
    const { waiting } = await seenIn(root);
    await keepSeen(root, { waiting: waiting.filter(({ id }) => !ids.includes(id)) });
  },
});
const without = (devices: readonly PushDevice[], endpoint: string): PushDevice[] =>
  devices.filter((one) => one.endpoint !== endpoint);
async function forget(root: string, endpoint: string): Promise<void> {
  const { devices } = await seenIn(root);
  await keepSeen(root, { devices: without(devices, endpoint) });
}

async function devKey(root: string): Promise<string | undefined> {
  const [own, { key }] = await Promise.all([findKey(root), seenIn(root)]);
  return own?.key ?? key;
}

/** Answers `startPush()` for an app whose server does not. Undefined when something else was asked for. */
export async function answerDev(root: string, request: DevRequest): Promise<Response | undefined> {
  const { originalUrl = request.url ?? '', method = 'GET', headers } = request;
  if (originalUrl.split('?')[0] !== ADDRESS) return undefined;
  try {
    let key = await devKey(root);
    if (key === undefined) {
      key = await makeKey();
      await keepSeen(root, { key });
    }
    const site = `http://${headers.host ?? 'localhost'}`;
    const push = createPush({
      key,
      site,
      async save(device) {
        const { devices } = await seenIn(root);
        const others = without(devices, device.endpoint);
        await keepSeen(root, { site, devices: [...others, device] });
        if (others.length < devices.length) return;
        console.warn('okeru: a browser takes notifications now. Send one: bunx okeru push "Hello"');
      },
      remove: (endpoint) => forget(root, endpoint),
      queue: queueIn(root),
    });
    return await push.answer(
      new Request(site + ADDRESS, {
        method,
        headers: { 'content-type': headers['content-type'] ?? '' },
        ...(method === 'GET' || method === 'HEAD' ? {} : { body: await bodyOf(request) }),
      }),
    );
  } catch (error) {
    console.warn(error instanceof Error ? error.message : error);
    return new Response(null, { status: 500 });
  }
}

/** `okeru push <title>` */
export async function sendDev(root: string, title: string, open?: string): Promise<string> {
  if (title === '') throw new Error('okeru: say what to send, such as `okeru push "Hello"`');
  const { site, devices } = await seenIn(root);
  if (devices.length === 0) {
    throw new Error(
      'okeru: no browser has asked for notifications in the development server of Vite yet. Open the app there, and press the button that calls startPush()',
    );
  }
  const push = createPush({
    key: await devKey(root),
    site,
    remove: (endpoint) => forget(root, endpoint),
    queue: queueIn(root),
  });
  const { sent, failed } = await push.send(devices, {
    title,
    ...(open === undefined ? {} : { open }),
  });
  if (sent === 0) {
    throw new Error(
      `okeru: nothing was sent. ${failed[0]?.reason ?? 'The browsers are gone, so press the button again'}`,
    );
  }
  return `okeru: sent to ${String(sent)} of ${String(devices.length)}`;
}
