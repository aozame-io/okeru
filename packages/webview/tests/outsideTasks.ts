/** What `outside.ts` runs in the page. Each sees only what it is given. */
export type Results = Record<string, unknown>;
export type Own = {
  okeruWindow: { appFetch: typeof fetch; appWindows: () => Promise<unknown[]> };
};

/** Everything by which a page can load or send something. */
export const loadAll = async (address: string): Promise<Results> => {
  const added = <Name extends keyof HTMLElementTagNameMap>(
    name: Name,
    from: Partial<HTMLElementTagNameMap[Name]>,
  ): Promise<string> =>
    new Promise((resolve) => {
      const one = Object.assign(document.createElement(name), from);
      one.addEventListener('load', () => resolve('there'));
      one.addEventListener('error', () => resolve('error'));
      setTimeout(resolve, 3000, 'nothing');
      document.body.append(one);
    });
  const failure = async (what: Promise<Response>): Promise<string> => {
    try {
      const answer = await what;
      return await answer.text();
    } catch (error) {
      return (error as Error).name;
    }
  };
  const inWorker = (): Promise<string> =>
    new Promise((resolve) => {
      const text = `fetch('${address}/worker').then((answer) => answer.text()).catch((error) => error.name).then(postMessage)`;
      const worker = new Worker(URL.createObjectURL(new Blob([text])));
      worker.addEventListener('message', ({ data }) => resolve(String(data)));
      worker.addEventListener('error', () => resolve('error'));
      setTimeout(resolve, 3000, 'nothing');
    });
  const socket = (): Promise<string> =>
    new Promise((resolve) => {
      try {
        const one = new WebSocket(`${address.replace('http', 'ws')}/socket`);
        one.addEventListener('open', () => resolve('open'));
        one.addEventListener('error', () => resolve('error'));
      } catch {
        resolve('error');
      }
      setTimeout(resolve, 3000, 'nothing');
    });
  Reflect.deleteProperty(globalThis, 'wasLoaded');
  const heard: string[] = [];
  const { error: say } = console;
  console.error = (...what: unknown[]) => void heard.push(what.map(String).join(' '));
  const [fetched, worker, connected, byWindow] = await Promise.all([
    failure(fetch(`${address}/fetch`)),
    inWorker(),
    socket(),
    failure((globalThis as unknown as Own).okeruWindow.appFetch(`${address}/window`)),
    added('img', { src: `${address}/picture` }),
    added('script', { src: `${address}/script` }),
    added('link', { rel: 'stylesheet', href: `${address}/style` }),
    added('iframe', { src: `${address}/frame` }),
    added('iframe', { srcdoc: `<img src="${address}/within">` }),
  ]);
  navigator.sendBeacon(`${address}/beacon`);
  await new Promise((resolve) => {
    setTimeout(resolve, 500);
  });
  console.error = say;
  const told = heard.filter((one) => one.includes(`connect to ${address}. Add it to`)).length;
  return { fetched, worker, connected, byWindow, told, script: 'wasLoaded' in globalThis };
};
/** Whether there is WebRTC, which no policy holds back: in the page, in a frame that has only begun, and in one that is closed off. */
export const peers = async (): Promise<unknown[]> => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const begun = typeof (frame.contentWindow as Window & typeof globalThis).RTCPeerConnection;
  const closed = document.createElement('iframe');
  closed.sandbox.add('allow-scripts');
  closed.srcdoc = '<script>parent.postMessage(typeof RTCPeerConnection, "*")</script>';
  const said = new Promise((resolve) => {
    addEventListener('message', ({ data, source }) => {
      if (source === closed.contentWindow) resolve(data);
    });
    setTimeout(resolve, 5000, 'nothing');
  });
  document.body.append(closed);
  return [typeof RTCPeerConnection, begun, await said];
};
/** Whether a frame that shows `path`, which the window has no page for, lets the page out. */
export const byWayOf = async (path: string, address: string): Promise<string> => {
  const frame = document.createElement('iframe');
  frame.src = path;
  document.body.append(frame);
  await new Promise((resolve) => {
    frame.addEventListener('load', resolve);
    setTimeout(resolve, 2000);
  });
  try {
    const other = frame.contentWindow as Window & typeof globalThis;
    const answer = await other.fetch(`${address}/around`);
    return await answer.text();
  } catch (error) {
    return (error as Error).name;
  }
};
/** What the app has of its own is as in any browser. */
export const useOwn = async (): Promise<Results> => {
  // What never comes is not to hang the test
  const soon = <Value>(what: Promise<Value>): Promise<Value | undefined> =>
    Promise.race([
      what,
      new Promise<undefined>((resolve) => {
        setTimeout(() => resolve(undefined), 5000);
      }),
    ]);
  const picture = (src: string): Promise<boolean> =>
    new Promise((resolve) => {
      const one = Object.assign(new Image(), { src });
      one.addEventListener('load', () => resolve(true));
      one.addEventListener('error', () => resolve(false));
    });
  const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
  const data = canvas.toDataURL();
  const answer = await fetch(data);
  const blob = await answer.blob();
  const frame = document.createElement('iframe');
  frame.src = '/other.html?frame';
  document.body.append(frame);
  const isLoaded = await soon(
    new Promise((resolve) => {
      frame.addEventListener('load', () => resolve(true));
    }),
  );
  const inside = frame.contentWindow as (Window & typeof globalThis & Results) | null;
  if (inside === null || isLoaded !== true) return { isLoaded };
  inside.eval(
    'globalThis.fromFrame = parent.document.title === "" ? "" : "read"; parent.hello = "from the frame"',
  );
  const letters = await soon(inside.fetch('/letters.txt'));
  return {
    picture: await soon(picture('/icon.png')),
    data: await soon(picture(data)),
    blob: await soon(picture(URL.createObjectURL(blob))),
    // oxlint-disable-next-line no-eval -- it is what is tried
    evaluated: globalThis.eval('1 + 1'),
    reads: inside['fromFrame'],
    writes: (globalThis as unknown as Results)['hello'],
    letters: await letters?.text(),
    functions: 'okeruWindow' in inside,
  };
};
/** Shows the other site, and speaks with it as web pages do. `at` is how far that came, should it hang. */
export const meet = (address: string): Promise<Results> =>
  new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.allow = 'microphone; geolocation; clipboard-read';
    const said: Results = {};
    addEventListener('message', ({ data, origin, source }) => {
      if (source !== frame.contentWindow || origin !== address) return;
      Object.assign(said, data);
      if ('ready' in data) frame.contentWindow?.postMessage('milk', address);
      else if ('echo' in data) frame.contentWindow?.postMessage('begin', address);
      else if ('got' in data) setTimeout(resolve, 1500, { ...said, still: location.href });
    });
    setTimeout(resolve, 60_000, said);
    frame.src = `${address}/frame`;
    document.body.append(frame);
  });
