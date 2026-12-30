/**
 * Ends the process of the page, and makes the page hang, in real windows: `mise run test:window -- recover`. Only the page that it happens to may
 * be loaded anew, and the person is asked before one that hangs is.
 */
import { join } from 'node:path';

import { errorLogOf } from './with/errorLogOf';
import { closeWindow } from './with/frame';
import { events, hands, picture } from './with/hands';
import { found, make, TEXTS } from './with/made';

const { platform } = process;
/** Longer than it takes until the person is asked: the system sees it first (Edge after up to 15 seconds), then the window looks. */
const ASKED_AFTER = platform === 'linux' ? 16_000 : 35_000;

/** The processes of the pages. A Mac has those of all apps beside each other. */
const LIST = {
  darwin: ['pgrep', '-f', 'com.apple.WebKit.WebContent'],
  win32: [
    'powershell',
    '-NoProfile',
    '-Command',
    `Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -match '--type=renderer' } | ForEach-Object { $_.ProcessId }`,
  ],
}[platform as string] ?? ['pgrep', '-f', 'WebKitWebProcess'];
/** The one that all pages of an app belong to on Windows. */
const EDGE = `Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -notmatch '--type=' -and $_.CommandLine -match 'okeru-webview' } | ForEach-Object { $_.ProcessId }`;
async function numbers(command: readonly string[]): Promise<number[]> {
  const text = await Bun.$`${command}`.nothrow().quiet().text();
  return text.split(/\s+/u).filter(Boolean).map(Number);
}
const before = new Set(await numbers(LIST));
const pages = async (): Promise<number[]> => {
  const all = await numbers(LIST);
  return all.filter((one) => !before.has(one));
};

type Page = { load: string; why: string | null; isSame: boolean; said: unknown };
const isPage = (said: object): said is Page => 'load' in said;
/** The page that the window has after `load`. */
const next = (path: string, load: string): Promise<Page> =>
  found(path, (said): said is Page => isPage(said) && said.load !== load);
const now = (path: string): Promise<Page> => found(path, isPage);
const answered = (path: string): Promise<Page> =>
  found(path, (said): said is Page => isPage(said) && said.said !== null);

const problems: unknown[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.error(`okeru-webview: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push({ what, is, wanted });
};

/** Ends processes until a page is gone: a system may have some that wait for the next page. */
async function crash(isGone: () => Promise<boolean>): Promise<void> {
  const [one] = await pages();
  if (one === undefined) throw new Error('there is no process of a page');
  console.error(`okeru-webview: ${String(one)} is ended`);
  process.kill(one, 'SIGKILL');
  await Bun.sleep(4000);
  if (!(await isGone())) await crash(isGone);
}
/** Presses the button with these words in a dialog of the app. */
const pressed = (words: string): string => `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -Namespace Okeru -Name User -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string kind, string title);
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint what, uint x, uint y, uint data, UIntPtr more);
'@
$dialog = [Windows.Automation.AutomationElement]::FromHandle([Okeru.User]::FindWindow('#32770', 'Sample'))
$named = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::NameProperty, '${words}')
$at = $dialog.FindFirst([Windows.Automation.TreeScope]::Descendants, $named).Current.BoundingRectangle
[void][Okeru.User]::SetCursorPos($at.X + $at.Width / 2, $at.Y + $at.Height / 2)
[Okeru.User]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
[Okeru.User]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)`;
/** The second button. On Linux the mouse finds it: the dialog is the only large window with the name of the app. Elsewhere its words do. */
async function reload(): Promise<void> {
  const words = TEXTS.reload.nl;
  if (platform === 'win32') await Bun.$`powershell -NoProfile -Command ${pressed(words)}`.quiet();
  else if (platform === 'darwin')
    await events(
      `click button "${words}" of sheet 1 of window 1 of (first process whose frontmost is true)`,
    );
  else {
    const all = await Bun.$`xdotool search --onlyvisible --name ${'^Sample$'}`.text();
    const sizes = await Promise.all(
      all
        .trim()
        .split('\n')
        .map(async (id) => {
          const text = await Bun.$`xdotool getwindowgeometry --shell ${id}`.text();
          const [width = 0, height = 0] = ['WIDTH', 'HEIGHT'].map((name) =>
            Number(new RegExp(`^${name}=(\\d+)$`, 'mu').exec(text)?.[1]),
          );
          return { id, width, height };
        }),
    );
    const dialog = sizes.find(({ width }) => width > 100);
    if (dialog === undefined) throw new Error('there is no dialog');
    const { id, width, height } = dialog;
    const at = [Math.round(width * 0.75), height - 16].map(String);
    await Bun.$`xdotool mousemove --window ${id} ${at} click 1`.quiet();
  }
}

await using made = await make([], { LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' }, {}, () => [
  '--error-log',
]);
const { folder, open } = made;
const file = async (name: string): Promise<string> => {
  const path = join(folder, `recover-${name}.txt`);
  await Bun.write(path, 'begin');
  return path;
};

try {
  const paths = await Promise.all(['one', 'two'].map(file));
  const both = open(...paths);
  const all = (): Promise<Page[]> => Promise.all(paths.map(now));
  const first = await all();
  same(
    'at first there is no reason',
    first.map(({ why }) => why),
    [null, null],
  );
  const isOther = async (): Promise<boolean> => {
    const pagesNow = await all();
    return pagesNow.some(({ load }, at) => load !== first[at]?.load);
  };
  await crash(isOther);
  const second = await all();
  const again = second.filter(({ load }, at) => load !== first[at]?.load);
  same(
    'only the page that crashed is loaded anew, and knows why',
    again.map(({ why, isSame }) => [why, isSame]),
    [['crashed', true]],
  );
  if (platform === 'win32') {
    const [edge = 0] = await numbers(['powershell', '-NoProfile', '-Command', EDGE]);
    process.kill(edge, 'SIGKILL');
    const third = await Promise.all(paths.map((path, at) => next(path, second[at]?.load ?? '')));
    same(
      'both come back when Edge has ended',
      third.map(({ why }) => why),
      ['crashed', 'crashed'],
    );
  }
  both.kill();
  await both.exited;

  const path = await file('three');
  const app = open(path);
  const { load } = await now(path);
  await Bun.write(path, 'reload');
  const own = await next(path, load);
  same('a page that reloads itself has no reason', own.why, null);

  await Bun.write(path, 'ask');
  await Bun.sleep(platform === 'darwin' ? 25_000 : 5000);
  await hands.press('Enter');
  const asked = await answered(path);
  same('a page that asks does not hang', asked.said, true);

  /** Someone who uses it: some systems see only then that it hangs. */
  const hang = async (long: number, meanwhile?: () => Promise<void>): Promise<void> => {
    await Bun.write(path, `hang ${String(long)}`);
    await Bun.sleep(1500);
    await meanwhile?.();
    await hands.press('a');
    await Bun.sleep(ASKED_AFTER);
  };
  await hang(ASKED_AFTER + 15_000);
  await picture('frozen');
  await hands.press('Enter');
  const patient = await answered(path);
  same('one that is waited for goes on', [patient.said, patient.load], ['went on', own.load]);

  const close = (): Promise<void> => closeWindow(String(app.pid));
  await Bun.write(path, 'speak nl');
  await found(path, (said): said is Page => isPage(said) && said.said === 'speaks');
  await hang(1_000_000, close);
  await picture('frozen-nl');
  await reload();
  const thawed = await next(path, own.load);
  same('one that hangs is loaded anew', thawed.why, 'frozen');
  await Bun.sleep(3000);
  const left = await pages();
  if (platform === 'linux') same('its process has ended', left.length, 1);

  // The other page was to close, and this one has something to lose
  await Bun.write(path, 'keep');
  await answered(path);
  await close();
  await Bun.sleep(4000);
  same('the next page is asked before it closes', app.exitCode, null);
  await hands.press('Escape');

  const crashed = async (from: string): Promise<Page> => {
    await crash(async () => {
      const page = await now(path);
      return page.load !== from;
    });
    return now(path);
  };
  const once = await crashed(thawed.load);
  const twice = await crashed(once.load);
  same('it comes back twice', [once.why, twice.why], ['crashed', 'crashed']);
  const last = await pages();
  last.forEach((one) => {
    process.kill(one, 'SIGKILL');
  });
  await Bun.sleep(6000);
  const third = await now(path);
  same('it is left alone the third time', third.load, twice.load);
  await picture('gone');
  await hands.press('Enter');
  const opened = await next(path, twice.load);
  same('the person can open it again', opened.why, 'crashed');
  const log = await errorLogOf(made.kept);
  same(
    'all of it is written down',
    [
      'The page crashed',
      'The page did not answer, and the person was asked',
      'The person chose to load the page anew',
    ].filter((what) => !log.some(({ title }) => title === what)),
    [],
  );
  app.kill();
} catch (error) {
  await picture('recover');
  throw error;
}
if (problems.length === 0) console.error('okeru-webview: the page comes back');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
