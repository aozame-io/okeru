/** 端末の中で動く試験。結果を 1 行ずつ画面に出し、このパソコンのサーバーへ送る（../device.ts） */
import { appSystem, signInAt } from '../../src/inPage';
import { LARGE, piece } from './large';

const SERVER = 'http://localhost:4815';
const list = document.createElement('ul');
document.body.append(list);

const tell = async (name: string, body: string): Promise<void> => {
  await fetch(`${SERVER}/${name}`, { method: 'POST', body });
};
const results: Record<string, string> = {};
async function check(name: string, run: () => unknown): Promise<void> {
  void tell('at', name); // 止まったときに、どこまで進んだかが分かる
  try {
    const value = await run();
    results[name] = value === undefined ? 'ok' : JSON.stringify(value);
  } catch (error) {
    results[name] = `failed: ${String(error)}`;
  }
  const line = document.createElement('li');
  line.textContent = `${name}: ${results[name] ?? ''}`;
  list.append(line);
}
const codeOf = async (path: string): Promise<number> => {
  const { status } = await fetch(path);
  return status;
};
const statusOf = async (path: string, headers = {}): Promise<unknown> => {
  const answer = await fetch(path, { headers });
  const text = await answer.text();
  return [
    answer.status,
    answer.headers.get('content-type')?.split(';')[0],
    text.slice(0, 20).trim(),
  ];
};

const times = Number(localStorage.getItem('times') ?? '0') + 1;
localStorage.setItem('times', String(times));

await check('address', () => location.origin);
await check('system', () => appSystem());
await check('times', () => times);
await check('secure', () => isSecureContext);
await check('script', () => 'okeruApp' in globalThis && !('serviceWorker' in navigator));
await check('standalone', () => Reflect.get(navigator, 'standalone'));
await check('file', () => statusOf('/_app/あ b.txt'));
await check('hidden', () => statusOf('/.well-known/a.json'));
await check('folder', () => statusOf('/in/'));
await check('named', () => statusOf('/about'));
await check('route', () => statusOf('/items/3'));
await check('missing', () => codeOf('/none.js'));
await check('packed', () => codeOf('/_app/main.js.gz'));
await check('outside', () => codeOf('/%2e%2e/okeru.json'));
await check('part', async () => {
  const answer = await fetch('/numbers.txt', { headers: { range: 'bytes=2-4' } });
  return [answer.status, answer.headers.get('content-range'), await answer.text()];
});
await check('end', async () => {
  const answer = await fetch('/numbers.txt', { headers: { range: 'bytes=-3' } });
  return [answer.status, answer.headers.get('content-range'), await answer.text()];
});
await check('share', () => typeof navigator.share);
await check('digest', async () => {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(1));
  return digest.byteLength;
});
await check('database', async () => {
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  const asked = indexedDB.open('notes');
  asked.addEventListener('success', () => {
    resolve('open');
  });
  asked.addEventListener('error', () => {
    reject(new Error('no database'));
  });
  return promise;
});
await check('awake', async () => {
  const lock = await navigator.wakeLock.request('screen');
  await lock.release();
  return lock.released;
});
const deniedName = async (stream: Promise<MediaStream>): Promise<string> => {
  try {
    await stream;
    return 'given';
  } catch (error) {
    return error instanceof Error ? error.name : String(error);
  }
};
await check('camera', () => deniedName(navigator.mediaDevices.getUserMedia({ video: true })));
await check('microphone', () => deniedName(navigator.mediaDevices.getUserMedia({ audio: true })));
await check('dark', () => matchMedia('(prefers-color-scheme: dark)').matches);
await check('safe', () => [innerWidth, innerHeight, document.documentElement.clientHeight]);
await check('frame', async () => {
  // A page of another site, shown inside: it must not get what page.js has
  const frame = document.createElement('iframe');
  frame.sandbox.add('allow-scripts');
  frame.srcdoc = `<script>
    (async () => {
      const own = globalThis.webkit?.messageHandlers?.okeru;
      const save = { name: 'save', file: 'a', type: 'text/plain', data: 'YQ==' };
      const saved = own === undefined ? 'no way' : await own.postMessage(save).catch(() => 'refused');
      parent.postMessage([typeof globalThis.okeruApp, saved], '*');
    })();
  </script>`;
  frame.hidden = true;
  const { promise, resolve } = Promise.withResolvers<unknown>();
  setTimeout(resolve, 5000, 'nothing came');
  addEventListener('message', (event) => {
    if (event.source === frame.contentWindow) resolve(event.data);
  });
  document.body.append(frame);
  return promise;
});
/** The app still answers the page, whatever a frame in it has asked for. */
const isAnswered = async (): Promise<boolean> => {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  setTimeout(resolve, 5000, false);
  const lock = async (): Promise<void> => {
    const held = await navigator.wakeLock.request('screen');
    await held.release();
    resolve(true);
  };
  void lock();
  return promise;
};
const shown = async (frame: HTMLIFrameElement): Promise<void> => {
  const { promise, resolve } = Promise.withResolvers<unknown>();
  frame.addEventListener('load', resolve);
  frame.hidden = true;
  document.body.append(frame);
  await promise;
  // What it asks for as it opens takes a moment to come to the app
  const waited = Promise.withResolvers<unknown>();
  setTimeout(waited.resolve, 1000);
  await waited.promise;
};
await check('besideOther', async () => {
  const frame = document.createElement('iframe');
  frame.sandbox.add('allow-scripts');
  frame.srcdoc = `<script>fetch('${location.origin}/~okeru/hello', { mode: 'no-cors' }).catch(() => {});</script>`;
  await shown(frame);
  return isAnswered();
});
await check('besideOwn', async () => {
  const frame = document.createElement('iframe');
  frame.src = '/in/';
  await shown(frame);
  return isAnswered();
});
await tell('results', JSON.stringify(results));

function save(name: string, parts: string[]): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(parts, { type: 'text/plain' }));
  link.download = name;
  link.click();
}

/** このパソコンから、次に何をするかを聞く */
const next = async (): Promise<void> => {
  const answer = await fetch(`${SERVER}/next`);
  const what = await answer.text();
  if (what === 'save') save('okeru-note.txt', ['saved by the page']);
  // As large as a video. Its pieces are not alike, so that one that is missing or in another place shows
  if (what === 'large')
    save(
      'okeru-large.txt',
      Array.from({ length: LARGE }, (_, at) => piece(at)),
    );
  // oxlint-disable-next-line no-alert -- アプリが出すダイアログを試す
  if (what === 'confirm') void tell('answered', String(confirm('Do you want it?')));
  if (what === 'file') {
    const frame = document.createElement('iframe');
    frame.src = `${SERVER}/file.zip`;
    document.body.append(frame);
  }
  if (what === 'signIn' || what === 'close') {
    // 断られたときも、待ち続けずに理由を知らせる
    const link = await signInAt(`${SERVER}/${what}`, 'io.example.okeru-sample://signed-in').catch(
      String,
    );
    await tell('signedIn', String(link));
  }
  if (what === 'leave') location.href = 'https://example.com/';
  if (what === 'dark')
    void tell('dark', String(matchMedia('(prefers-color-scheme: dark)').matches));
  if (what === 'here') void tell('here', location.pathname);
  setTimeout(() => void next(), 300);
};
void next();
