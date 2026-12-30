/**
 * The camera, the microphone and the screen in the real window: seen and heard, recorded, saved into a file, refused to an app that does
 * not say that it uses them, and a computer that has none: `mise run test:window -- media`.
 *
 * What gives the picture and the sound is not real. On Linux it is outside of the web view, which finds it as it finds a real one
 * (media.py), but it can only be asked for the screen: WebKitGTK takes that picture out of the memory of a graphics card. On Windows and on a Mac it is what the web view has for its own tests, so what the system asks the person is left out.
 */
import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { desktop, type Desktop } from './with/desktop';
import { goThrough, hands, hasTitle, picture, type IsWaiting } from './with/hands';
import { found, make } from './with/made';

const { platform } = process;
const ALLOWED = ['camera=To try it', 'microphone=To try it', 'screen'];

type Env = Readonly<Record<string, string>>;
/** `tell`: what the system has to know of the program before it is opened. */
type Fake = { env: Env; tell?: (program: string) => Promise<unknown>; end: () => Promise<unknown> };
/** When media.py has all of it. */
async function isReady({ lines }: Pick<Desktop, 'lines'>, times = 300): Promise<void> {
  if (lines().includes('ready')) return;
  if (times === 0) throw new Error('media.py has not begun');
  await Bun.sleep(200);
  await isReady({ lines }, times - 1);
}
async function onLinux(): Promise<Fake> {
  // Short, as the path of a socket has to be
  const folder = await mkdtemp(join(tmpdir(), 'okeru-m-'));
  const library = join(folder, 'media.so');
  await Bun.$`cc -shared -fPIC -o ${library} ${join(import.meta.dir, 'with/media.c')}`;
  const shows = await desktop('media.py', folder);
  await isReady(shows);
  return {
    env: {
      DBUS_SESSION_BUS_ADDRESS: shows.address,
      LD_PRELOAD: library,
      PIPEWIRE_RUNTIME_DIR: folder,
      PULSE_SERVER: `unix:${folder}/sounds/pulse/native`,
    },
    async end() {
      await shows.end();
      await rm(folder, { recursive: true, force: true });
    },
  };
}
async function onMac(): Promise<Fake> {
  const folder = await mkdtemp(join(tmpdir(), 'okeru-media-'));
  const library = join(folder, 'media.dylib');
  const source = join(import.meta.dir, 'with/media.m');
  await Bun.$`clang -dynamiclib -fobjc-arc -framework WebKit -o ${library} ${source}`;
  return {
    env: { DYLD_INSERT_LIBRARIES: library },
    end: async () => rm(folder, { recursive: true, force: true }),
  };
}
const ARGUMENTS = '--use-fake-device-for-media-stream --auto-select-desktop-capture-source=screen';
const POLICY = String.raw`HKLM\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments`;
/**
 * WebView2 does not read the variable in a program that runs as an administrator, as all do in CI, but there it reads the policy:
 * https://learn.microsoft.com/microsoft-edge/webview2/concepts/security
 */
function onWindows(): Fake {
  const told = new Set<string>();
  return {
    env: { WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: ARGUMENTS },
    async tell(program) {
      const name = basename(program);
      // Only an administrator may write it, and only one needs it
      const { exitCode } = await Bun.$`reg add ${POLICY} /v ${name} /t REG_SZ /d ${ARGUMENTS} /f`
        .nothrow()
        .quiet();
      if (exitCode === 0) told.add(name);
    },
    end: async () =>
      Promise.all([...told].map(async (name) => Bun.$`reg delete ${POLICY} /v ${name} /f`.quiet())),
  };
}
const begin = { darwin: onMac, win32: onWindows }[platform as string] ?? onLinux;

type Said = Record<string, unknown> & { next: 'save' };
const isDone = (what: object): what is Said => 'next' in what && what.next === 'save';
/** Asks for the screen, and again if nothing came of it. */
async function ask(isWaiting: IsWaiting, times = 3): Promise<void> {
  await hands.press('a');
  await Bun.sleep(2000);
  if (times > 1 && platform === 'linux' && (await isWaiting())) await ask(isWaiting, times - 1);
}
/** What the page of an app says of all of it. It presses a key when it wants the screen. */
async function tried(
  allow: readonly string[],
  { env, tell }: Pick<Fake, 'env' | 'tell'>,
  after?: (said: Said, folder: string) => Promise<void>,
): Promise<Said> {
  await using made = await make(allow, env);
  const file = join(made.folder, 'media.txt');
  await Bun.write(file, 'first');
  await tell?.(made.program);
  made.open(file);
  try {
    await goThrough(file, [['screen', async (isWaiting) => ask(isWaiting)]]);
    const said = await found(file, isDone);
    console.error(Bun.inspect(said, { depth: 9 }));
    await after?.(said, made.folder);
    return said;
  } catch (error) {
    await picture('media');
    throw error;
  }
}

const problems: unknown[] = [];
const expect = (said: Said, expected: Record<string, unknown>): void => {
  Object.entries(expected).forEach(([name, value]) => {
    if (!Bun.deepEquals(said[name], value))
      problems.push({ name, expected: value, said: said[name] });
  });
};
const SEEN = { isWide: true, isPicture: true };
/** Saves what was recorded, where the person says. */
async function save({ size }: Said, folder: string): Promise<void> {
  // Nothing was recorded, and `all` says so
  if (size === 0) return;
  const to = join(folder, 'saved');
  await mkdir(to);
  const file = join(to, 'mine.mp4');
  await Bun.sleep(3000);
  await hasTitle('save');
  await hands.choose(file, async () => !(await Bun.file(file).exists()));
  await Bun.sleep(1000);
  const { size: saved } = await stat(file);
  if (saved !== size || saved < 1000) problems.push({ size, saved });
}

async function all(times: number): Promise<void> {
  const fake = await begin();
  try {
    expect(await tried(ALLOWED, fake, save), {
      both: { live: { ...SEEN, isLoud: true }, recorded: { ...SEEN, isLoud: true } },
      camera: ['video'],
      microphone: { isLoud: true },
      screen: { isGiven: true, ...(platform === 'linux' ? {} : { seen: SEEN, recorded: SEEN }) },
    });
    const refused = 'NotAllowedError';
    expect(await tried([], fake), {
      camera: refused,
      microphone: refused,
      both: refused,
      screen: refused,
    });
  } finally {
    await fake.end();
  }
  // On a busy computer the camera or the microphone of media.py may stop, for all that use it (seen in 2 of 55 runs, five at a time)
  if (problems.length === 0 || times === 1) return;
  console.error(
    'okeru-webview: once more, with a new camera and microphone',
    Bun.inspect(problems, { depth: 9 }),
  );
  problems.length = 0;
  await all(times - 1);
}
await all(platform === 'linux' ? 2 : 1);
// A Mac would ask the person first
if (platform !== 'darwin') {
  const missing = 'NotFoundError';
  expect(await tried(ALLOWED, { env: {} }), {
    camera: missing,
    microphone: missing,
    both: missing,
  });
}
if (problems.length === 0) console.error('okeru-webview: the page records what it was allowed to');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
