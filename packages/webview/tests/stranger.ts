/** Another site, for `outside.ts`: what it serves, and a page that tries what it should not have. */
export const ORIGIN = process.platform === 'win32' ? 'http://app.localhost' : 'app://localhost';

/** What a page has of the app, by its names. The web view of Windows has `launchQueue` of its own. */
export const functions = `Object.keys(window).filter((name) => /okeru${process.platform === 'win32' ? '' : '|launchQueue'}/i.test(name))`;

/** The page of the other site. It tries all that it should not have, and says what it got. */
const stranger = (own: string): string => `<!doctype html><title>Stranger</title>
<div id="edit" contenteditable>x</div><script>
const got = {};
const attempt = async (name, what) => {
  parent.postMessage({ at: name }, '*');
  try {
    const late = new Promise((resolve) => setTimeout(resolve, 3000, 'nothing'));
    got[name] = await Promise.race([what(), late]);
  } catch (error) { got[name] = error.name; }
};
addEventListener('message', async ({ data }) => {
  if (data !== 'begin') return parent.postMessage({ echo: data }, '*');
  await attempt('functions', () => ${functions});
  await attempt('document', () => parent.document.title);
  await attempt('script', () => typeof parent.okeruWindow);
  await attempt('file', async () => (await fetch('${ORIGIN}/letters.txt')).text());
  await attempt('window', async () => (await fetch('${ORIGIN}/~okeru/system', { method: 'POST', body: '' })).status);
  await attempt('clipboard', () => navigator.clipboard ? navigator.clipboard.readText() : 'NotAllowedError');
  await attempt('paste', () => {
    let pasted = '';
    addEventListener('paste', (event) => { pasted = event.clipboardData.getData('text'); });
    edit.focus();
    document.execCommand('paste');
    return pasted + (edit.textContent === 'x' ? '' : edit.textContent);
  });
  await attempt('microphone', async () => {
    if (!navigator.mediaDevices) return 'NotAllowedError';
    await navigator.mediaDevices.getUserMedia({ audio: true });
    return 'given';
  });
  await attempt('place', () => new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(() => resolve('given'), () => resolve('refused'));
  }));
  await attempt('notices', async () => (typeof Notification === 'undefined' ? 'denied' : (await Notification.requestPermission()) === 'granted'));
  ${process.platform === 'win32' ? '' : "await attempt('dialog', () => confirm('Is this the app?'));"}
  await attempt('windows', () => [1, 2, 3].map((number) => open('${own}/pop' + number) === null));
  await attempt('own window', () => open('${ORIGIN}/other.html') === null);
  await attempt('away', () => { top.location = '${own}/taken'; });
  parent.postMessage({ got }, '*');
});
parent.postMessage({ ready: true }, '*');
</script>`;

type Site = {
  address: string;
  asked: string[];
  /** What its page has sent home. */
  told: Promise<unknown>;
  [Symbol.dispose]: () => void;
};
/** `page`: what it shows at `/alone`. */
export function site(page = ''): Site {
  const asked: string[] = [];
  const { promise: told, resolve } = Promise.withResolvers<unknown>();
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request, own) {
      const { pathname } = new URL(request.url);
      asked.push(pathname.slice(1));
      if (own.upgrade(request)) return undefined;
      const headers = { 'access-control-allow-origin': '*' };
      if (pathname === '/told') resolve(await request.json());
      if (pathname === '/alone')
        return new Response(page, { headers: { ...headers, 'content-type': 'text/html' } });
      if (pathname === '/frame')
        return new Response(stranger(`http://127.0.0.1:${String(own.port)}`), {
          headers: { ...headers, 'content-type': 'text/html' },
        });
      if (pathname === '/script')
        return new Response('window.wasLoaded = true', {
          headers: { ...headers, 'content-type': 'text/javascript' },
        });
      if (pathname === '/style')
        return new Response("@import '/import'; body { background: url('/background') }", {
          headers: { ...headers, 'content-type': 'text/css' },
        });
      return new Response('hello', { headers });
    },
    websocket: { message: () => undefined },
  });
  return {
    address: `http://127.0.0.1:${String(server.port)}`,
    asked,
    told,
    [Symbol.dispose]: () => void server.stop(true),
  };
}
