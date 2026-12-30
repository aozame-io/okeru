/** The hands of a person, for each system: they press keys and move the mouse where the page has no say. */
import { readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { found } from './made';

const DRAG = join(import.meta.dir, 'drag');
/** What is pressed, in the words of all three systems. */
type Key = 'Control+f' | 'Control+j' | 'Enter' | 'Escape' | 'a' | 'n';
/** Whether the page still waits for what this step does. */
export type IsWaiting = () => Promise<boolean>;
type Hands = {
  press: (key: Key) => Promise<unknown>;
  /** Letters and nothing else. */
  type: (letters: string) => Promise<unknown>;
  /** Control (on a Mac Command), Shift and 9, which an app can have for itself while another one is in front. */
  everywhere: () => Promise<unknown>;
  /** In a window of the system to open or to save a file. */
  choose: (path: string, isWaiting: IsWaiting) => Promise<unknown>;
  /** The folder itself. */
  chooseFolder: (path: string, isWaiting: IsWaiting) => Promise<unknown>;
  /** All files of a folder. */
  chooseAll: (folder: string, isWaiting: IsWaiting) => Promise<unknown>;
  /** What takes files to a place on the screen with the mouse (drag/). */
  drag: (place: readonly string[], files: readonly string[]) => Promise<unknown>;
};

const windows: Hands = {
  press: (key) =>
    sendKeys(
      {
        Enter: '{ENTER}',
        Escape: '{ESC}',
        a: 'a',
        n: 'n',
        'Control+f': '^f',
        'Control+j': '^j',
      }[key],
    ),
  type: (letters) => sendKeys(letters),
  everywhere: () =>
    inPowershell(`Add-Type -Path '${join(import.meta.dir, 'menus.cs')}'; [Menus]::Everywhere()`),
  choose: (path) => inDialog(path, { enters: true, closes: true }),
  async chooseFolder(path) {
    await inDialog(path);
    // Enter would only go into the folder. The first button of every dialog of Windows has the number 1
    const script = `
      Add-Type -Namespace W -Name B -MemberDefinition '
        [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
        [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint what, IntPtr one, IntPtr two);'
      $dialog = [W.B]::GetForegroundWindow(); $button = [W.B]::GetDlgItem($dialog, 1)
      foreach ($i in 1..3) { if ([W.B]::GetForegroundWindow() -eq $dialog) { "button: $button"; [void][W.B]::PostMessage($button, 0xF5, 0, 0); Start-Sleep 2 } }`;
    console.error(await Bun.$`powershell -NoProfile -Command ${script}`.text());
  },
  async chooseAll(folder) {
    const names = await readdir(folder);
    await inDialog(folder, { enters: true });
    await Bun.sleep(1500);
    const all = names.map((name) => `"${name}"`).join(' ');
    await inDialog(all, { enters: true, closes: true });
  },
  drag([x = '', y = ''], files) {
    const list = files.map((file) => `'${file}'`).join(',');
    const script = `Add-Type -Path '${join(DRAG, 'windows.cs')}' -ReferencedAssemblies System.Windows.Forms, System.Drawing; [Drag]::Run(${x}, ${y}, @(${list}))`;
    return Bun.$`powershell -NoProfile -STA -Command ${script}`.text();
  },
};
const inPowershell = async (script: string): Promise<void> =>
  console.error(await Bun.$`powershell -NoProfile -STA -Command ${script}`.text());
async function inDialog(text: string, { enters = false, closes = false } = {}): Promise<void> {
  const given = `'${text.replaceAll("'", "''")}', $${String(enters)}, $${String(closes)}`;
  await inPowershell(
    `Add-Type -Path '${join(import.meta.dir, 'dialog.cs')}' -ReferencedAssemblies System.Windows.Forms; [Dialog]::Write(${given})`,
  );
}
const sendKeys = (keys: string): Promise<void> =>
  inPowershell(
    `Add-Type -AssemblyName System.Windows.Forms; Start-Sleep -Milliseconds 500; [System.Windows.Forms.SendKeys]::SendWait('${keys}')`,
  );

export const events = (what: string): Promise<unknown> =>
  Bun.$`osascript -e ${`tell application "System Events" to ${what}`}`.quiet();
const IN_FRONT = '(first process whose frontmost is true)';
/** What System Events says, or nothing where there is no such thing. */
async function ask(what: string): Promise<string> {
  const said = await Bun.$`osascript -e ${`tell application "System Events" to ${what}`}`
    .nothrow()
    .quiet();
  return said.stdout.toString().trim();
}
/** Asks again until `isIt`, for a computer may be slow. In the end it goes on, and says what there was. */
async function wait(what: string, isIt: (said: string) => boolean, tries = 20): Promise<boolean> {
  const said = await ask(what);
  if (isIt(said)) return true;
  if (tries > 1) {
    await Bun.sleep(500);
    return wait(what, isIt, tries - 1);
  }
  console.error(`${what}: ${said}`);
  return false;
}
/** What there is of windows of the system, and whether there is one to open or to save a file. */
const DIALOGS = `get (count of sheets of windows of ${IN_FRONT}) & (subrole of windows of ${IN_FRONT})`;
const isDialog = (said: string): boolean => /[1-9]|AXDialog/u.test(said);
/**
 * Presses the button to open or to save. While that window still goes to the folder, the key does nothing, so it is pressed again. By then
 * the window of the next step may be there, so the page is asked last.
 */
async function agree(isWaiting: IsWaiting, tries = 8): Promise<void> {
  await events('key code 36');
  await Bun.sleep(3000);
  const said = await ask(DIALOGS);
  if (tries === 1 || !isDialog(said) || !(await isWaiting())) return;
  console.error(`the window is still there: ${said}`);
  await agree(isWaiting, tries - 1);
}
/** Writes the path into the window to open a file. It has a field for that only when it is asked for one. */
async function toPath(path: string, tries = 3): Promise<void> {
  await wait(DIALOGS, isDialog);
  await events('keystroke "g" using {command down, shift down}');
  await Bun.sleep(1500);
  // The keys of a keyboard cannot write every name
  await Bun.$`pbcopy < ${new Blob([path])}`.env({ ...process.env, LC_ALL: 'en_US.UTF-8' });
  await events('keystroke "a" using command down');
  await events('keystroke "v" using command down');
  await Bun.sleep(1500);
  const field = `get value of attribute "AXValue" of (value of attribute "AXFocusedUIElement" of ${IN_FRONT})`;
  const isThere = await wait(field, (said) => said.normalize().endsWith(basename(path)), 4);
  if (!isThere && tries > 1) return toPath(path, tries - 1);
  await events('key code 36');
  await Bun.sleep(1500);
}
const mac: Hands = {
  press: (key) =>
    events(
      {
        Enter: 'key code 36',
        Escape: 'key code 53',
        a: 'keystroke "a"',
        n: 'keystroke "n"',
        'Control+f': 'keystroke "f" using command down',
        'Control+j': 'keystroke "j" using command down',
      }[key],
    ),
  type: (letters) => events(`keystroke "${letters}"`),
  everywhere: () => events('key code 25 using {command down, shift down}'),
  async choose(path, isWaiting) {
    await toPath(path);
    await agree(isWaiting);
  },
  async chooseFolder(path, isWaiting) {
    await toPath(path);
    await agree(isWaiting);
  },
  async chooseAll(folder, isWaiting) {
    const [first = ''] = await readdir(folder);
    await toPath(join(folder, first));
    await events('keystroke "a" using command down');
    await Bun.sleep(1000);
    await agree(isWaiting);
  },
  drag: (place, files) => Bun.$`swift ${join(DRAG, 'mac.swift')} ${place} ${files}`.text(),
};

const linux: Hands = {
  press: (key) =>
    Bun.$`xdotool key ${{ Enter: 'Return', Escape: 'Escape', a: 'a', n: 'n', 'Control+f': 'ctrl+f', 'Control+j': 'ctrl+j' }[key]}`.quiet(),
  type: (letters) => Bun.$`xdotool type --delay 60 ${letters}`.quiet(),
  everywhere: () => Bun.$`xdotool key ctrl+shift+9`.quiet(),
  async choose(path) {
    await paste(path);
    await Bun.$`xdotool key Return`.quiet();
  },
  async chooseFolder(path) {
    // The first time it is only made into the path of a folder
    await paste(path);
    await Bun.$`xdotool key Return`.quiet();
    await Bun.sleep(1500);
    await Bun.$`xdotool key Return`.quiet();
  },
  async chooseAll(folder) {
    // It goes to the folder, and then the keys are for the list
    await paste(folder);
    await Bun.$`xdotool key Return`.quiet();
    await Bun.sleep(1500);
    await Bun.$`xdotool key ctrl+a Return`.quiet();
  },
  drag: (place, files) =>
    Bun.$`${process.env['PYTHON'] ?? '/usr/bin/python3'} ${join(DRAG, 'linux.py')} ${place} ${files}`.text(),
};
async function paste(path: string): Promise<void> {
  // This opens the field for a path. It completes what is typed, so the whole path is pasted
  await Bun.$`xdotool key ctrl+l`.quiet();
  await Bun.sleep(1000);
  // It goes on for as long as the clipboard has what it gave, and would keep what it writes to open
  const clip = Bun.spawn(['xclip', '-selection', 'clipboard'], {
    stdio: [new Blob([path]), 'ignore', 'ignore'],
  });
  await clip.exited;
  await Bun.$`xdotool key ctrl+a ctrl+v`.quiet();
  await Bun.sleep(500);
}
export const hands: Hands = { darwin: mac, win32: windows }[process.platform as string] ?? linux;

/** What the windows of the system are called on Linux: the word on the button in the language of the person, or for `confirm` the app. */
const TITLES = (process.env['LANG'] ?? '').startsWith('ja')
  ? { open: '開く', save: '保存', ask: 'Sample' }
  : { open: 'Open', save: 'Save', ask: 'Sample' };
/** Fails unless the window is there. The other systems name theirs without us. */
export async function hasTitle(kind: keyof typeof TITLES): Promise<void> {
  if (process.platform !== 'linux') return;
  const title = TITLES[kind];
  const shown = await Bun.$`xdotool search --onlyvisible --name ${`^${title}$`}`.nothrow().quiet();
  if (shown.stdout.toString().trim() === '') throw new Error(`no window is called ${title}`);
}

type Said = { next: string };
const isAt =
  (name: string) =>
  (what: object): what is Said =>
    'next' in what && what.next === name;

export type Step = readonly [name: string, act: (isWaiting: IsWaiting) => Promise<unknown>];
/** `settles`: how long the system may take until its own window is there. Does each thing once the page has written into the file `said` that it is the turn of that. */
export async function goThrough(
  said: string,
  steps: readonly Step[],
  settles = 3000,
): Promise<void> {
  await steps.reduce(async (before, [name, act]) => {
    await before;
    console.error(`okeru-webview: ${name}`);
    try {
      await found(said, isAt(name));
      // Until the system shows its window, of which the page knows nothing
      await Bun.sleep(settles);
      await act(async () => {
        const now: unknown = await Bun.file(said).json();
        return typeof now === 'object' && now !== null && isAt(name)(now);
      });
    } catch (error) {
      await picture(name);
      throw error;
    }
  }, Promise.resolve());
}

/** Whether it still waits after some time, in which a slow page may get what was done. */
async function goesOnWaiting(isWaiting: IsWaiting, looks = 20): Promise<boolean> {
  // The page may be writing just now
  const waits = await isWaiting().catch(() => true);
  if (!waits || looks === 1) return waits;
  await Bun.sleep(250);
  return goesOnWaiting(isWaiting, looks - 1);
}
/** Does it again while the page has not got it, for a busy computer can miss what the mouse does. The page has to write down at once that it has. */
export async function untilTaken(
  isWaiting: IsWaiting,
  act: () => Promise<unknown>,
  tries = 3,
): Promise<void> {
  await act();
  if (tries === 1 || !(await goesOnWaiting(isWaiting))) return;
  console.error('okeru-webview: the page has not got it, so it is done again');
  await untilTaken(isWaiting, act, tries - 1);
}

/** What was on the screen when it went wrong, for whoever has to find out. */
export async function picture(name: string): Promise<void> {
  const to = process.env['PICTURES'];
  if (to === undefined) return;
  const path = join(to, `${name}.png`);
  const script = `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $p=New-Object System.Drawing.Bitmap $b.Width,$b.Height; [System.Drawing.Graphics]::FromImage($p).CopyFromScreen(0,0,0,0,$p.Size); $p.Save('${path}');`;
  const command = {
    darwin: ['screencapture', '-x', path],
    win32: ['powershell', '-NoProfile', '-Command', script],
  }[process.platform as string] ?? ['import', '-window', 'root', path];
  await Bun.$`mkdir -p ${to}`.quiet();
  await Bun.$`${command}`.nothrow().quiet();
}
