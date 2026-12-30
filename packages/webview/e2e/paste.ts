/**
 * Pastes from the page of an app into other apps, as an app for phrases does, and opens the settings of the system:
 * `mise run test:window -- paste`.
 */
import { join } from 'node:path';

import { copied, put } from './with/board';
import { goThrough, hands, picture, type Step } from './with/hands';
import { found, make } from './with/made';

const { platform } = process;
const PAPER = join(import.meta.dir, 'with/paper');
const isEnd = (what: object): what is Record<string, unknown> =>
  'next' in what && what.next === 'end';

/** Another app with a window to write in, once it is in front. */
type Paper = { readonly text: () => Promise<string>; readonly close: () => Promise<unknown> };
async function paper(folder: string, name: string): Promise<Paper> {
  const file = join(folder, `${name}.json`);
  await Bun.write(file, '');
  const command = {
    darwin: ['swift', join(PAPER, 'mac.swift'), file],
    win32: [
      'powershell',
      '-NoProfile',
      '-STA',
      '-Command',
      `Add-Type -Path '${join(PAPER, 'windows.cs')}' -ReferencedAssemblies System.Windows.Forms, System.Drawing; [Paper]::Run('${file}')`,
    ],
  }[platform as string] ?? [
    process.env['PYTHON'] ?? '/usr/bin/python3',
    join(PAPER, 'linux.py'),
    file,
  ];
  const app = Bun.spawn(command, { stdio: ['ignore', 'inherit', 'inherit'] });
  await found(file, (what): what is object => 'ready' in what);
  return {
    async text() {
      // The keys may come a little later than the page hears that they were sent
      await Bun.sleep(1000);
      const { text } = (await Bun.file(file).json()) as { text: string };
      return text;
    },
    close() {
      app.kill();
      return app.exited;
    },
  };
}
/** What the window of the settings is called, or on Windows whether there is one. */
async function settings(left = 2): Promise<string> {
  await Bun.sleep(4000);
  const ask = {
    darwin: [
      'osascript',
      '-e',
      'tell application "System Events" to get name of windows of process "System Settings"',
    ],
    win32: [
      'powershell',
      '-NoProfile',
      '-Command',
      '(Get-Process SystemSettings -ErrorAction SilentlyContinue | Measure-Object).Count',
    ],
  }[platform as string];
  if (ask === undefined) return '';
  const said = await Bun.$`${ask}`.nothrow().quiet();
  const name = said.stdout.toString().trim();
  // A slow machine may need longer
  return (name === '' || name === '0') && left > 0 ? settings(left - 1) : name;
}

/** Those of Windows sometimes crash when they go from one page to another, whoever opens them. So each page is opened anew. */
const closeSettings = async (): Promise<unknown> =>
  platform === 'win32'
    ? Bun.$`powershell -NoProfile -Command ${'Stop-Process -Name SystemSettings -Force -ErrorAction SilentlyContinue'}`
        .nothrow()
        .quiet()
    : undefined;

/** Something goes wrong while the page pastes. A Mac does not let itself be disturbed from here. */
async function disturb(): Promise<void> {
  if (platform === 'linux') {
    // The keys are held, so that it waits, and the person goes to the first app again
    await Bun.$`xdotool keydown ctrl keydown shift key 9`.quiet();
    await Bun.sleep(300);
    const front = await Bun.$`xdotool getactivewindow`.text();
    const all = await Bun.$`xdotool search --name ^Paper$`.text();
    const other = all.split('\n').find((one) => one !== front.trim());
    await Bun.$`xdotool windowactivate --sync ${other ?? ''}`.quiet();
    await Bun.sleep(300);
    await Bun.$`xdotool keyup shift keyup ctrl`.quiet();
  } else if (platform === 'win32') {
    const holder = Bun.spawn(
      [
        'powershell',
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-STA',
        '-File',
        join(PAPER, 'holder.ps1'),
      ],
      { stdio: ['ignore', 'pipe', 'inherit'] },
    );
    const said = await holder.stdout.getReader().read();
    expect('the clipboard is held', new TextDecoder().decode(said.value).trim(), 'True');
    await hands.everywhere();
    await Bun.sleep(1000);
    holder.kill();
    await holder.exited;
  } else await hands.everywhere();
}

// Without a desktop nobody would know which window is in front. Where there is one already, this ends at once
const desk =
  platform === 'linux'
    ? Bun.spawn(['openbox'], { stdio: ['ignore', 'ignore', 'ignore'] })
    : undefined;
// A window that is there before it would never come to be in front
if (desk !== undefined) await Bun.sleep(1000);
const problems: unknown[] = [];
const expect = (what: string, is: unknown, expected: unknown): void => {
  console.error(`${what}: ${JSON.stringify(is)}`);
  if (!Bun.deepEquals(is, expected)) problems.push({ what, is, expected });
};

{
  await using made = await make(
    [
      'bluetooth',
      'camera',
      'location',
      'login',
      'microphone',
      'network',
      'notifications',
      'paste',
      'screen',
      'shortcuts',
    ],
    {},
    {},
    () => ['--service', '_ipp._tcp'],
  );
  const file = join(made.folder, 'paste.txt');
  await Promise.all([Bun.write(file, 'first'), put('前のもの')]);
  const one = await paper(made.folder, 'one');
  made.open(file);
  let two: Paper | undefined;
  /** The step before each one has opened it. */
  const pages = new Map<string, string>();
  let before = 'bluetooth';
  const page = (name: string): Step => [
    name,
    async () => {
      pages.set(before, await settings());
      before = name;
      await closeSettings();
      await hands.everywhere();
    },
  ];
  const steps: Step[] = [
    ['first', hands.everywhere],
    [
      'behind',
      async () => {
        expect('the first app has', await one.text(), '貼り付け');
        two = await paper(made.folder, 'two');
        await hands.everywhere();
      },
    ],
    [
      'again',
      async () => {
        expect('the second app has', await two?.text(), '定型文 1');
        await hands.everywhere();
      },
    ],
    [
      'late',
      async () => {
        expect('the second app has', await two?.text(), '定型文 1定型文 1');
        await disturb();
      },
    ],
    [
      'nobody',
      async () => {
        // An order for a terminal would be gone, and what was not to be pasted is nowhere
        const last = platform === 'darwin' ? '途中[201~' : '';
        expect('the second app has', await two?.text(), `定型文 1定型文 1${last}`);
        expect('the first app still has', await one.text(), '貼り付け');
        await Promise.all([one.close(), two?.close()]);
        await Bun.sleep(1000);
        await hands.everywhere();
      },
    ],
    [
      'bluetooth',
      async () => {
        // Whoever cannot paste has it in the clipboard. Windows may have found yet another app
        expect('the clipboard has', await copied(), 'だれもいない');
        await hands.everywhere();
      },
    ],
    ...['camera', 'location', 'login', 'microphone', 'network', 'notifications'].map(page),
    ...['paste', 'screen', 'shortcuts'].map(page),
  ];
  try {
    await goThrough(file, steps);
    const said = await found(file, isEnd);
    console.error(Bun.inspect(said), pages);
    const hasPages = platform !== 'linux';
    Object.entries({
      keys: [],
      may: true,
      asked: true,
      first: true,
      behind: 1,
      again: true,
      ...(platform === 'linux' ? { nobody: false } : {}),
      late: platform === 'darwin',
      bluetooth: platform === 'darwin',
      camera: hasPages,
      location: platform === 'win32',
      login: hasPages,
      microphone: hasPages,
      network: platform === 'darwin',
      notifications: hasPages,
      paste: platform === 'darwin',
      screen: platform === 'darwin',
      shortcuts: false,
    }).forEach(([name, expected]) => expect(name, said[name], expected));
    // A Mac leaves the last page open when there is none to open
    const isWrong = ([name, seen]: [string, string]): boolean =>
      said[name] === true ? seen === '' || seen === '0' : platform === 'win32' && seen !== '0';
    const wrong = [...pages].filter(isWrong);
    if (wrong.length > 0) problems.push({ wrong });
  } catch (error) {
    await picture('paste');
    throw error;
  }
}
{
  await using made = await make();
  const file = join(made.folder, 'no-paste.txt');
  await Promise.all([Bun.write(file, 'first'), put('元のまま')]);
  made.open(file);
  const no = 'NotAllowedError';
  const said = await found(file, isEnd);
  expect('an app that did not say so', said, {
    paste: no,
    may: no,
    asked: no,
    settings: no,
    next: 'end',
  });
  expect('the clipboard has', await copied(), '元のまま');
}
desk?.kill();
if (problems.length === 0) console.error('okeru-webview: the page pastes where it should');
else {
  await picture('paste-end');
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
