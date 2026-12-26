/**
 * Uses the app with keys, as a person does: a new window, the windows of the system to open and to save a file, `confirm`, and
 * closing with something that is not saved. Those are not of the page, so only the system can press keys in them:
 * `mise run test:keys`.
 */
import { join } from 'node:path';

import { ends, found, make } from './made';

/** What is pressed, in the words of all three systems. */
type Key = 'Enter' | 'Escape' | 'a';
type Hands = { press: (key: Key) => Promise<unknown>; choose: (path: string) => Promise<unknown> };

const windows: Hands = {
  press: (key) => sendKeys({ Enter: '{ENTER}', Escape: '{ESC}', a: 'a' }[key]),
  choose: (path) =>
    sendKeys(`${path.replaceAll(/[+^%~(){}[\]]/gu, '{$&}')}{ENTER}`, { isInDialog: true }),
};
/** `isInDialog`: waits until a dialog of Windows is in front, which takes long the first time. The class of all of them is #32770. */
async function sendKeys(keys: string, { isInDialog = false } = {}): Promise<void> {
  const script = `
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -Namespace W -Name U -MemberDefinition '
      [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
      [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int n);'
    function Front { $s = New-Object System.Text.StringBuilder 256; [void][W.U]::GetClassName([W.U]::GetForegroundWindow(), $s, 256); $s.ToString() }
    $end = (Get-Date).AddSeconds(30)
    while (${isInDialog ? '$true' : '$false'} -and (Front) -ne '#32770' -and (Get-Date) -lt $end) { Start-Sleep -Milliseconds 200 }
    Start-Sleep -Milliseconds 500
    "in front: $(Front)"
    [System.Windows.Forms.SendKeys]::SendWait('${keys.replaceAll("'", "''")}')`;
  console.error(await Bun.$`powershell -NoProfile -STA -Command ${script}`.text());
}

const events = (what: string): Promise<unknown> =>
  Bun.$`osascript -e ${`tell application "System Events" to ${what}`}`.quiet();
const mac: Hands = {
  press: (key) => events({ Enter: 'key code 36', Escape: 'key code 53', a: 'keystroke "a"' }[key]),
  async choose(path) {
    // The window has a field for a path only after this
    await events('keystroke "g" using {command down, shift down}');
    await Bun.sleep(1500);
    await events(`keystroke ${JSON.stringify(path)}`);
    await Bun.sleep(1500);
    await events('key code 36');
    await Bun.sleep(1500);
    await events('key code 36');
  },
};

const linux: Hands = {
  press: (key) => Bun.$`xdotool key ${{ Enter: 'Return', Escape: 'Escape', a: 'a' }[key]}`.quiet(),
  async choose(path) {
    // With the first letter the field for a path opens. It completes what is typed, so the whole path is pasted
    await Bun.$`xdotool key slash`.quiet();
    await Bun.sleep(1000);
    // It goes on for as long as the clipboard has what it gave, and would keep what it writes to open
    const clip = Bun.spawn(['xclip', '-selection', 'clipboard'], {
      stdio: [new Blob([path]), 'ignore', 'ignore'],
    });
    await clip.exited;
    await Bun.$`xdotool key ctrl+a ctrl+v`.quiet();
    await Bun.sleep(500);
    await Bun.$`xdotool key Return`.quiet();
  },
};
const hands = { darwin: mac, win32: windows }[process.platform as string] ?? linux;

await using made = await make();
const { folder, open } = made;
const said = join(folder, 'keys.txt');
const chosen = join(folder, 'chosen.txt');
const saved = join(folder, 'saved.txt');
await Promise.all([Bun.write(said, 'first'), Bun.write(chosen, 'mine')]);

const app = open(said);
/** What the menu of the Dock does, which has no keys. */
const asDock = (): Promise<unknown> => {
  const script = `ObjC.import('AppKit'); $.NSRunningApplication.runningApplicationWithProcessIdentifier(${String(app.pid)}).terminate`;
  return Bun.$`osascript -l JavaScript -e ${script}`.quiet();
};
/** Three times, as when the key is held. Then the person wants to stay. */
async function quits(quit: () => Promise<unknown>): Promise<void> {
  await quit();
  await quit();
  await quit();
  await Bun.sleep(4000);
  await hands.press('Escape');
}

const steps: readonly (readonly [name: string, act: () => Promise<unknown>])[] = [
  ['another', () => hands.press('a')],
  ['open', () => hands.choose(chosen)],
  ['save', () => hands.choose(saved)],
  ['cancel', () => hands.press('Escape')],
  ['agree', () => hands.press('Enter')],
  ['disagree', () => hands.press('Escape')],
  ['stay', () => hands.press('Escape')],
  ...(process.platform === 'darwin'
    ? ([
        ['quit', () => quits(() => events('keystroke "q" using command down'))],
        ['dock', () => quits(asDock)],
      ] as const)
    : []),
  ['leave', () => hands.press('Enter')],
];
type Said = { next: string };
const isAt =
  (name: string) =>
  (what: object): what is Said =>
    'next' in what && what.next === name;

await steps.reduce(async (before, [name, act]) => {
  await before;
  console.error(`okeru-webview: ${name}`);
  try {
    await found(said, isAt(name));
    // Until the system shows its window, of which the page knows nothing
    await Bun.sleep(3000);
    await act();
  } catch (error) {
    await picture(name);
    throw error;
  }
}, Promise.resolve());
const hasEnded = await ends(app);
const last: unknown = await Bun.file(said).json();
const expected = {
  another: 'open',
  open: 'chosen.txt: mine',
  save: 'saved.txt: saved',
  cancel: 'AbortError',
  agree: true,
  disagree: false,
  stay: 1,
  ...(process.platform === 'darwin' ? { quit: 1, dock: 1 } : {}),
  next: 'leave',
};
const text = await Bun.file(saved).text();
if (hasEnded && text === 'saved' && Bun.deepEquals(last, expected))
  console.error('okeru-webview: the keys do what they should');
else {
  await picture('end');
  console.error({ hasEnded, text, last, expected });
  process.exitCode = 1;
}

/** What was on the screen when it went wrong, for whoever has to find out. */
async function picture(name: string): Promise<void> {
  const to = process.env['PICTURES'];
  if (to === undefined) return;
  const path = join(to, `${name}.png`);
  const script = `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $p=New-Object System.Drawing.Bitmap $b.Width,$b.Height; [System.Drawing.Graphics]::FromImage($p).CopyFromScreen(0,0,0,0,$p.Size); $p.Save('${path}'); $q=New-Object System.Drawing.Bitmap $p,800,600; $m=New-Object IO.MemoryStream; $q.Save($m,[System.Drawing.Imaging.ImageFormat]::Jpeg); 'JPG64:'+[Convert]::ToBase64String($m.ToArray())`;
  const command = {
    darwin: ['screencapture', '-x', path],
    win32: ['powershell', '-NoProfile', '-Command', script],
  }[process.platform as string] ?? ['import', '-window', 'root', path];
  await Bun.$`mkdir -p ${to}`.quiet();
  console.error(await Bun.$`${command}`.nothrow().text());
}
