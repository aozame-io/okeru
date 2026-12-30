import { tryAwake } from './awake';
import { RUNS, runs, showsBadge } from './badge';
import { OTHER, tellBounds, withBounds } from './bounds';
import { whenClosed } from './closing';
import { throughCommand, withCommand } from './command';
import { findDevices } from './devices';
/**
 * A small app that does what an installed web app does with a file, and then tries what a page must not be able to do. It writes
 * what it found into the file that it was opened with (../window.ts reads it).
 */
import { tryDisk, tryRemembered } from './disk';
import { write, type Handle, pause, until } from './file';
import { searches } from './find';
import { BEHIND, lies, showsGlass } from './glass';
import { guided } from './guide';
import {
  afterReload,
  came,
  type Launch,
  showLink,
  signsIn,
  withLaunches,
  withLink,
} from './launch';
import { showsLook, lookRefused } from './look';
import { tryMedia } from './media';
import { withMenus, withoutMenus, withKey } from './menus';
import { pastes, pastesNot } from './paste';
import { tryPower } from './power';
import { runPrograms } from './programs';
import { recover } from './recover';
import { trySecrets } from './secrets';
import { fromStore } from './store';
import { PRESSED, trySystem } from './system';
import { TAB, takeTabs, withTabs } from './tabs';
import { showsBar } from './titleBar';
import { upload } from './upload';

type Choice = { suggestedName?: string; types?: readonly object[] };
declare const showOpenFilePicker: (choice: Choice) => Promise<Handle[]>;
declare const showSaveFilePicker: (choice: Choice) => Promise<Handle>;
declare const launchQueue: {
  setConsumer: (consumer: (launch: Launch) => void) => void;
};

const BEGAN = Date.now();
const TEXT = { description: 'Text', accept: { 'text/plain': ['.txt'] } };
/** The address of another window for a page of the app. It says so where both can read it, and closes itself. */
const CHILD = '#child';

/** The answer to a question to the window that does not come through the functions the window gives. */
async function status(path: string, word?: string): Promise<number> {
  const headers = word === undefined ? {} : { 'x-okeru': word };
  const answer = await fetch(path, { method: 'POST', headers });
  return answer.status;
}

/** What a frame of another origin in the page gets. A web view may have the pickers of its own, so it is asked for what only the window adds. */
async function fromFrame(): Promise<unknown> {
  const { promise, resolve } = Promise.withResolvers<unknown>();
  addEventListener('message', ({ data }) => resolve(data), { once: true });
  const frame = document.createElement('iframe');
  frame.sandbox.add('allow-scripts');
  frame.srcdoc = `<script type="module">
    const asked = fetch('${location.origin}/~okeru/read/0', { method: 'POST' });
    const said = await asked.then((answer) => answer.text(), () => 'refused');
    const given = 'okeruMayClose' in window;
    parent.postMessage({ said, given }, '*');
  </script>`;
  document.body.append(frame);
  return promise;
}

/** Questions that the page takes back while the window answers. On a Mac each late answer is an error that the window has to stand. */
async function takeBack(): Promise<void> {
  const asked = Array.from({ length: 500 }, async (_, at) => {
    const signal = AbortSignal.timeout(1 + (at % 20));
    await fetch('./manifest.webmanifest', { signal }).catch(() => undefined);
  });
  await Promise.all(asked);
}

/** What a file has after a part of it was written over. */
async function writeInside(handle: Handle): Promise<string> {
  await write(handle, 'abcdef');
  const into = await handle.createWritable({ keepExistingData: true });
  await into.seek(1);
  await into.write('BC');
  await into.truncate(4);
  await into.close();
  const file = await handle.getFile();
  return file.text();
}

/** The part of a file of the page that was asked for, as a video asks for it. */
async function part(range: string): Promise<unknown> {
  const answer = await fetch('./letters.txt', { headers: { range } });
  return [answer.status, answer.headers.get('content-range'), await answer.text()];
}

/** How long the page waits for a file of 64 MB, both ways, in milliseconds. */
async function writeMuch(handle: Handle): Promise<{ write: number; read: number }> {
  const much = new Uint8Array(64 * 1024 * 1024).fill(7);
  const start = performance.now();
  const into = await handle.createWritable();
  await into.write(much.buffer);
  await into.close();
  const written = performance.now();
  const file = await handle.getFile();
  const read = new Uint8Array(await file.arrayBuffer());
  const end = performance.now();
  if (read.length !== much.length || read.at(-1) !== 7)
    throw new Error('it is not what was written');
  return { write: written - start, read: end - written };
}

async function run(handle: Handle): Promise<void> {
  const { innerWidth: width, innerHeight: height } = globalThis;
  await takeBack();
  const file = await handle.getFile();
  await write(handle, 'written over');
  const again = await handle.getFile();
  const found = {
    name: file.name,
    text: await file.text(),
    isDated: Math.abs(file.lastModified - Date.now()) < 60_000,
    again: await again.text(),
    isSame: await handle.isSameEntry(handle),
    withoutWord: await status('/~okeru/read/0'),
    wrongWord: await status('/~okeru/read/0', '0'),
    outside: await status('/%2e%2e%2fpage.js'),
    frame: await fromFrame(),
    hasWorker: 'serviceWorker' in navigator,
    inside: await writeInside(handle),
    parts: [await part('bytes=2-4'), await part('bytes=-2'), await part('bytes=90-')],
    size: [width, height],
    times: { ...(await writeMuch(handle)), began: BEGAN },
  };
  // The page has to be there still after it tried to leave for a file
  location.href = 'file:///etc/hosts';
  await pause(500);
  await write(handle, JSON.stringify(found));
  // Whoever reads it writes this into the file, and that is seen here
  await until(async () => {
    const now = await handle.getFile();
    return (await now.text()) === 'close' ? true : undefined;
  });
  window.close();
}

/** What a person does with the keys, one after the other (../keys.ts): each step is written down before it begins. */
async function withKeys(handle: Handle): Promise<void> {
  const done: Record<string, unknown> = {};
  const step = async (name: string, task: () => unknown): Promise<void> => {
    await write(handle, JSON.stringify({ ...done, next: name }));
    done[name] = await task();
  };
  const textOf = async (chosen: Handle | undefined): Promise<string> => {
    const file = await chosen?.getFile();
    return `${file?.name ?? ''}: ${(await file?.text()) ?? ''}`;
  };
  // A Mac keeps it from one test to the next
  localStorage.removeItem('child');
  await step('another', async () => {
    addEventListener('keydown', () => void window.open(`./index.html${CHILD}`), { once: true });
    return until(() => localStorage.getItem('child') ?? undefined);
  });
  await step('open', async () => {
    const [chosen] = await showOpenFilePicker({ types: [TEXT] });
    return textOf(chosen);
  });
  await step('save', async () => {
    const chosen = await showSaveFilePicker({ suggestedName: 'new.txt', types: [TEXT] });
    await write(chosen, 'saved');
    return textOf(chosen);
  });
  await step('cancel', async () => {
    try {
      await showOpenFilePicker({});
      return 'chosen';
    } catch (error) {
      return error instanceof DOMException ? error.name : String(error);
    }
  });
  /* oxlint-disable no-alert -- この窓で動くかを試す */
  await step('agree', () => confirm('Yes?'));
  await step('disagree', () => confirm('No?'));
  /* oxlint-enable no-alert */
  let asked = 0;
  addEventListener('beforeunload', (event) => {
    asked += 1;
    event.preventDefault();
    // So slow that whoever wants to close it does so again before there is an answer
    const end = performance.now() + 1500;
    // oxlint-disable-next-line no-restricted-syntax -- 答えるまで画面を止める
    while (performance.now() < end) {}
  });
  /** How often the page was asked, while the window was to close and the person said no. */
  const stays = async (begin: () => void): Promise<number> => {
    asked = 0;
    begin();
    await until(() => (asked > 0 ? true : undefined));
    // Long enough for the window to close, if it did not wait for the answer
    await pause(8000);
    return asked;
  };
  await step('stay', () =>
    stays(() => {
      window.close();
      window.close();
      window.close();
    }),
  );
  if (navigator.userAgent.includes('Macintosh')) {
    await step('quit', () => stays(() => undefined));
    await step('dock', () => stays(() => undefined));
  }
  await step('leave', () => window.close());
}

// The second one is in the menu of the icon (manifest.webmanifest)
if (location.hash === CHILD || location.search === '?from=icon') {
  localStorage.setItem('child', location.search || 'open');
  window.close();
} else if (location.search.startsWith('?link=')) showLink();
else if (location.hash === OTHER) tellBounds();
else if (location.hash === BEHIND) lies();
else if (location.hash === RUNS) void runs();
else if (location.hash === TAB) takeTabs();
else if (location.hash === PRESSED) {
  localStorage.setItem('pressed', 'opened');
  window.close();
} else
  launchQueue.setConsumer((launch) => {
    const {
      files: [handle],
    } = launch;
    if (came(launch) || handle === undefined) return;
    void (async () => {
      try {
        // Chosen in the menu of the file
        if (location.search === '?from=files') {
          await write(handle, JSON.stringify({ from: 'files' }));
          window.close();
          return;
        }
        const all: Record<string, (handle: Handle) => Promise<void>> = {
          'disk.txt': tryDisk,
          'again.txt': tryRemembered,
          'closed.txt': tryRemembered,
          'again.okerusample': afterReload,
          'badge.txt': showsBadge,
          'command.txt': withCommand,
          'bar.txt': showsBar,
          'find.txt': searches,
          'find-below.txt': searches,
          'glass.txt': showsGlass,
          'keys.txt': withKeys,
          'media.txt': tryMedia,
          'launches.txt': withLaunches,
          'link.txt': withLink,
          'signs-in.txt': signsIn,
          'key.txt': withKey,
          'bounds.txt': withBounds,
          'look.txt': showsLook,
          'no-look.txt': lookRefused,
          'closing.txt': whenClosed,
          'menus.txt': withMenus,
          'no-menus.txt': withoutMenus,
          'guide.txt': guided,
          'paste.txt': pastes,
          'no-paste.txt': pastesNot,
          'awake.txt': tryAwake,
          'power.txt': tryPower,
          'secrets.txt': trySecrets,
          'secrets-again.txt': trySecrets,
          'no-secrets.txt': trySecrets,
          'tabs.txt': withTabs,
          'store.txt': fromStore,
          'system.txt': trySystem,
          'programs.txt': runPrograms,
          'refused.txt': trySystem,
          'devices.txt': findDevices,
          'bluetooth.txt': findDevices,
          'no-devices.txt': findDevices,
          'through.txt': throughCommand,
          'upload.txt': upload,
        };
        const isRecovered = handle.name.startsWith('recover');
        await (isRecovered ? recover : (all[handle.name] ?? run))(handle);
      } catch (error) {
        await write(handle, JSON.stringify({ error: String(error) }));
      }
    })();
  });
