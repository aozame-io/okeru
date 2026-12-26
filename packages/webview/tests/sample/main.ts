/**
 * A small app that does what an installed web app does with a file, and then tries what a page must not be able to do. It writes
 * what it found into the file that it was opened with (../window.ts reads it).
 */
type Writable = { write: (text: string) => Promise<void>; close: () => Promise<void> };
type Handle = {
  getFile: () => Promise<File>;
  createWritable: () => Promise<Writable>;
  isSameEntry: (other: Handle) => Promise<boolean>;
};
declare const launchQueue: {
  setConsumer: (consumer: (launch: { files: readonly Handle[] }) => void) => void;
};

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

async function write(handle: Handle, text: string): Promise<void> {
  const into = await handle.createWritable();
  await into.write(text);
  await into.close();
}

/** Questions that the page takes back while the window answers. On a Mac each late answer is an error that the window has to stand. */
async function takeBack(): Promise<void> {
  const asked = Array.from({ length: 500 }, async (_, at) => {
    const signal = AbortSignal.timeout(1 + (at % 20));
    await fetch('./manifest.webmanifest', { signal }).catch(() => undefined);
  });
  await Promise.all(asked);
}

async function run(handle: Handle): Promise<void> {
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
  };
  // The page has to be there still after it tried to leave for a file
  location.href = 'file:///etc/hosts';
  setTimeout(() => void write(handle, JSON.stringify(found)), 500);
}

launchQueue.setConsumer(({ files: [handle] }) => {
  if (handle !== undefined) void run(handle);
});
