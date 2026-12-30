/**
 * What the window adds to a page before anything else runs in it: the parts of the web that Chrome and Edge have for installed apps,
 * and that the web views of the systems do not. An app that works as an installed web app needs no line of code for the window.
 *
 * The window puts the word that only this page knows before it, as `PASS` (`page/ask.ts`).
 */
import { listenForLeaving, openingElsewhere, showsElsewhere } from './page/another';
import { ask, askAndWait, asOwn, isAllowed, keepOwn, system } from './page/ask';
import { badge } from './page/badge';
import { sized } from './page/bounds';
import { tellOfPolicy } from './page/connect';
import { disk, okeruDisk } from './page/disk';
import { okeruDrag } from './page/drop';
import { hearErrors } from './page/errors';
import { choose, type Choice, type GivenFile } from './page/files';
import { showDirectoryPicker } from './page/folder';
import { textIn } from './page/given';
import { listenForLanguage } from './page/language';
import { launchQueue, okeruLaunched } from './page/launch';
import { helper } from './page/link';
import { getUserMediaOfLinux } from './page/media';
import { Notice, okeruNotified } from './page/notification';
import { playOwnFiles } from './page/playing';
import { okeruSlept } from './page/power';
import { okeruSignedIn } from './page/signIn';
import { okeru, okeruChosen } from './page/system';
import { overlay } from './page/titleBar';
import { okeruSent, okeruWindows, windows } from './page/windows';

// Once this script has ended, for in a copy for tests `test/driver.ts` comes after it with a fetch() of its own
queueMicrotask(keepOwn);

/** A download asks where to: a web view has no list of downloads, and the person would not find it. */
async function download({ href, download: name }: HTMLAnchorElement): Promise<void> {
  const answer = await fetch(href);
  const bytes = await answer.blob();
  try {
    const [file] = await choose(true, { suggestedName: name });
    const into = await file?.createWritable();
    await into?.write(bytes);
    await into?.close();
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
  }
}
const isDownload = (link: HTMLAnchorElement): boolean =>
  link.hasAttribute('download') && /^(?:blob|data):/u.test(link.href);
// oxlint-disable-next-line typescript/unbound-method -- 下で、押されたリンクに付けて呼ぶ
const { click } = HTMLAnchorElement.prototype;
/** Also for a link that is on no page, which tells nobody that it was clicked. */
HTMLAnchorElement.prototype.click = function onClick(this: HTMLAnchorElement): void {
  if (isDownload(this)) void download(this);
  else if (!showsElsewhere(this)) click.call(this);
};
addEventListener('click', (event) => {
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  if (event.defaultPrevented || link === null || !isDownload(link)) return;
  event.preventDefault();
  void download(link);
});
listenForLeaving();
listenForLanguage();
tellOfPolicy();

hearErrors();

let isLeft = false;
// Nobody is to hear of it twice, should the web view still tell of it by itself. These stand before all that the app adds
const hearOnce = (event: Event): void => {
  if (isLeft && event.isTrusted) event.stopImmediatePropagation();
};
addEventListener('pagehide', hearOnce, true);
addEventListener('visibilitychange', hearOnce, true);
/**
 * Tells the page that it goes, for many keep something only now. The program ends as soon as its windows are gone, and by itself the web
 * view would often not come to it any more. What is in `localStorage` before the window hears the answer is kept.
 */
function leave(): void {
  dispatchEvent(new PageTransitionEvent('pagehide'));
  Object.defineProperties(document, {
    visibilityState: { value: 'hidden', configurable: true },
    hidden: { value: true, configurable: true },
  });
  isLeft = true;
  document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  void ask('closing', 'false');
}

const added = {
  okeruWindow: { ...okeru, ...windows, ...(isAllowed('files') ? { disk } : {}), helper },
  okeruDisk,
  okeruSent,
  okeruWindows,
  okeruChosen,
  okeruSignedIn,
  okeruSlept,
  okeruDrag,
  okeruLaunched,
  launchQueue,
  showOpenFilePicker: (choice?: Choice): Promise<GivenFile[]> => choose(false, choice),
  showSaveFilePicker: async (choice?: Choice) => {
    const [file] = await choose(true, choice);
    return file;
  },
  // An app that has a button to quit
  close(): void {
    void ask('close');
  },
  /** The window asks before it closes, as a browser does. */
  okeruMayClose(): void {
    const event = new Event('beforeunload', { cancelable: true });
    if (dispatchEvent(event)) leave();
    else void ask('closing', 'true');
  },
  /** The person has said that the window may close all the same. */
  okeruLeave: leave,
};
const say = (text: unknown, asks: boolean): string =>
  askAndWait('say', JSON.stringify({ text: String(text), asks }));
/** Those that the web view of a Mac leaves out without a word: `confirm` would always say no. */
const addedOnMac = {
  alert: (text: unknown = ''): void => void say(text, false),
  confirm: (text: unknown = ''): boolean => say(text, true) === 'true',
  print: (): void => void ask('print'),
  ...(isAllowed('notifications') ? { Notification: Notice, okeruNotified } : {}),
};
const dialogs = {
  alert: alert.bind(globalThis),
  confirm: confirm.bind(globalThis),
  prompt: prompt.bind(globalThis),
};
/** The web view of Linux does not say whether it is a frame that asks. Without the word, the window shows none of them. */
const addedOnLinux = {
  alert: (text: unknown = ''): void => dialogs.alert(asOwn(String(text))),
  confirm: (text: unknown = ''): boolean => dialogs.confirm(asOwn(String(text))),
  prompt: (text: unknown = '', usual: unknown = ''): string | null =>
    dialogs.prompt(asOwn(String(text)), String(usual)),
};
Object.entries({
  ...added,
  ...sized,
  // Edge has it, too. Its folders could not be given to anything else of the window, so all three systems have the same
  showDirectoryPicker,
  ...(system === 'macos' ? addedOnMac : {}),
  ...(system === 'linux' ? addedOnLinux : {}),
  open: openingElsewhere(open.bind(globalThis)),
}).forEach(([name, value]) => {
  Object.defineProperty(globalThis, name, { value, configurable: true });
});
// The others ask each time, or say no when nothing was pressed. The one of Windows only has to be allowed to
if (system !== 'windows' && isAllowed('clipboard')) {
  const clipboard = {
    async readText(): Promise<string> {
      return textIn(await ask('copied'));
    },
    async writeText(text: unknown): Promise<void> {
      await ask('copy', String(text));
    },
  };
  Object.entries(clipboard).forEach(([name, value]) => {
    Object.defineProperty(navigator.clipboard, name, { value, configurable: true });
  });
}
// A page that came without encryption has none
if (system === 'linux' && 'MediaDevices' in globalThis) {
  // oxlint-disable-next-line typescript/unbound-method -- it is called with the `this` of the page
  const { getUserMedia } = MediaDevices.prototype;
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    value: getUserMediaOfLinux(getUserMedia),
    configurable: true,
    writable: true,
  });
}
if (system === 'linux') playOwnFiles();
if (isAllowed('badge'))
  Object.entries(badge).forEach(([name, value]) => {
    Object.defineProperty(navigator, name, { value, configurable: true });
  });
if (overlay !== undefined)
  Object.defineProperty(navigator, 'windowControlsOverlay', { value: overlay, configurable: true });
// There is nothing to keep for when there is no network: the page is on the computer
Reflect.deleteProperty(Navigator.prototype, 'serviceWorker');
