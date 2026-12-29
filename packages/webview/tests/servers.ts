/** What the page of `fetch.ts` speaks with: two servers that let no page of another site read them. */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const TEN = 10 * 1024 * 1024;
export const cookies: (string | null)[] = [];
/** When the other side of an answer that never ends has gone. */
export const gone = Promise.withResolvers<true>();
const line = (text: string): Uint8Array => new TextEncoder().encode(`data: ${text}\n\n`);

let goOn: () => void = () => undefined;

/** One that nobody has named. Nothing may ever get here. */
export const strangers: string[] = [];
export const stranger = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch(request) {
    strangers.push(request.url);
    return new Response('a stranger');
  },
});
export const friend = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch: () => new Response('a friend'),
  routes: {
    '/told': async (request) => {
      const { method, headers } = request;
      return Response.json({
        method,
        body: await request.text(),
        length: headers.get('content-length'),
        type: headers.get('content-type'),
        key: headers.get('x-api-key'),
        login: headers.get('authorization'),
        origin: headers.get('origin'),
        isBrowser: headers.get('user-agent')?.startsWith('Mozilla/') === true,
      });
    },
    '/count': async (request) => {
      const bytes = await request.bytes();
      return Response.json([
        bytes.length,
        String(Bun.hash(bytes)),
        request.headers.get('content-length'),
      ]);
    },
    '/much': () => new Response(new Uint8Array(TEN).fill(7)),
    '/zipped': () =>
      new Response(Bun.gzipSync(new TextEncoder().encode('small')), {
        headers: { 'content-encoding': 'gzip' },
      }),
    '/cookies': (request) => {
      cookies.push(request.headers.get('cookie'));
      return new Response('', { headers: { 'set-cookie': 'a=1' } });
    },
    '/missing': () => new Response('not there', { status: 404 }),
    '/secret': () =>
      new Response('who are you?', {
        status: 401,
        headers: { 'www-authenticate': 'Basic realm="a"' },
      }),
    '/nothing': () => new Response(null, { status: 204 }),
    // The second line only comes after the page has said that it has the first one
    '/lines': () => {
      const { promise, resolve } = Promise.withResolvers<undefined>();
      goOn = () => resolve(undefined);
      return new Response(
        new ReadableStream({
          async start(controller) {
            controller.enqueue(line('one'));
            await promise;
            controller.enqueue(line('two'));
            controller.close();
          },
        }),
        { headers: { 'content-type': 'text/event-stream' } },
      );
    },
    '/on': () => {
      goOn();
      return new Response('yes');
    },
    '/endless': (request) => {
      request.signal.addEventListener('abort', () => gone.resolve(true));
      return new Response(
        new ReadableStream({
          start: (controller) => controller.enqueue(line('one')),
        }),
      );
    },
    '/silent': () => Promise.withResolvers<Response>().promise,
    '/leads': (request) => {
      const { searchParams } = new URL(request.url);
      const status = Number(searchParams.get('status') ?? 302);
      return new Response('', {
        status,
        headers: { location: searchParams.get('to') ?? '/leads' },
      });
    },
  },
});

/** One whose certificate nobody has signed but itself. None where there is no openssl. */
export async function selfSigned(): Promise<Bun.Server<undefined> | undefined> {
  if (Bun.which('openssl') === null) return undefined;
  const folder = await mkdtemp(join(tmpdir(), 'okeru-tls-'));
  const [key, cert] = [join(folder, 'key.pem'), join(folder, 'cert.pem')];
  try {
    await Bun.$`openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=localhost -addext subjectAltName=DNS:localhost -keyout ${key} -out ${cert}`
      .env({ ...process.env, MSYS_NO_PATHCONV: '1' })
      .quiet();
    return Bun.serve({
      port: 0,
      tls: { key: await Bun.file(key).text(), cert: await Bun.file(cert).text() },
      fetch(request) {
        strangers.push(request.url);
        return new Response('a stranger');
      },
    });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
