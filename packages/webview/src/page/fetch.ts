/**
 * `appFetch()` of `@okeru/webview/page`: `fetch()`, but the window speaks to the server (`host/src/fetch.rs`), so that it does not
 * matter whether the server lets other sites in. The window never follows to another address. That is done here, by asking it anew, and
 * so it looks at each address.
 */
import { ask } from './ask';
import { blobOf } from './form';
import { type FetchNumber, fetchNumberIn, headIn } from './given';
import { type Bytes, joined, letGo, partOf, PIECE, piecesOf, sizeOf, type Whole } from './pieces';

type Wanted = {
  readonly url: URL;
  readonly method: string;
  readonly headers: Headers;
  readonly body: Whole | ReadableStream<Uint8Array> | null;
  readonly redirect: RequestRedirect;
  readonly signal: AbortSignal | null;
};
/** As browsers have it. */
const MOST = 20;
/** When the page is loaded again, the window ends what the one before has begun. */
const LOAD = String(performance.timeOrigin);

/** Whether it could be done. */
async function isDone(task: Promise<unknown>): Promise<boolean> {
  try {
    await task;
    return true;
  } catch {
    return false;
  }
}
// The window may have closed
const stop = (number: FetchNumber): void => void isDone(ask(`fetchstop/${String(number)}`));
/** An answer that nobody has read to its end, and that nobody can read any more. */
const unread = new FinalizationRegistry<FetchNumber>(stop);

/** A Response can have no address when it is made, and leaves out the cookies that the server wants to set. */
class Answer extends Response {
  readonly #url: string;
  readonly #isRedirected: boolean;
  readonly #headers: Headers;
  constructor(
    body: ReadableStream<Uint8Array<ArrayBuffer>> | null,
    { status, statusText, headers }: { status: number; statusText: string; headers: Headers },
    { url, isRedirected }: { url: string; isRedirected: boolean },
  ) {
    super(body, { status, statusText, headers });
    this.#url = url;
    this.#isRedirected = isRedirected;
    this.#headers = headers;
  }
  override get url(): string {
    return this.#url;
  }
  override get redirected(): boolean {
    return this.#isRedirected;
  }
  override get headers(): Headers {
    return this.#headers;
  }
  override clone(): Answer {
    const { body } = super.clone();
    const { status, statusText } = this;
    return new Answer(
      body,
      { status, statusText, headers: new Headers(this.#headers) },
      { url: this.#url, isRedirected: this.#isRedirected },
    );
  }
}

/** What the window has begun, until the page has all of it or wants no more. */
class Exchange {
  readonly #name: string;
  readonly #number: FetchNumber;
  #isRefused = false;
  readonly #isOver = new AbortController();
  /** Fails when the page wants no more of it. */
  readonly #ended = Promise.withResolvers<never>();
  constructor(number: FetchNumber, signal: AbortSignal | null) {
    this.#number = number;
    this.#name = String(number);
    // It may be that nobody waits for it
    void isDone(this.#ended.promise);
    if (signal === null) return;
    const giveUp = (): void => this.giveUp(signal.reason);
    signal.addEventListener('abort', giveUp, { signal: this.#isOver.signal });
    if (signal.aborted) giveUp();
  }
  end(why?: unknown): void {
    this.#isOver.abort(why);
    stop(this.#number);
  }
  giveUp(why: unknown): void {
    this.#ended.reject(why);
    this.end(why);
  }
  async #give(piece: Bytes): Promise<void> {
    // The server may answer before it has everything. What went wrong otherwise is said with the answer
    this.#isRefused = !(await isDone(ask(`fetchsend/${this.#name}`, piece)));
    if (this.#isRefused) throw new Error('nobody takes it any more');
  }
  async send(body: Whole | ReadableStream<Uint8Array>): Promise<void> {
    /** One that is a copy, and nobody else's. */
    const giveAway = async (piece: Bytes): Promise<void> => {
      await this.#give(piece);
      letGo(piece);
    };
    const options = { signal: this.#isOver.signal };
    try {
      await (body instanceof ReadableStream
        ? body.pipeTo(
            new WritableStream<Uint8Array>({
              write(piece) {
                if (!(piece instanceof Uint8Array))
                  throw new TypeError('a stream has to give Uint8Array');
                return giveAway(new Uint8Array(piece));
              },
            }),
            options,
          )
        : piecesOf(body).pipeTo(
            new WritableStream<Bytes>({
              write: body instanceof Blob ? giveAway : (piece) => this.#give(piece),
            }),
            options,
          ));
      await isDone(ask(`fetchsent/${this.#name}`));
    } catch (error) {
      if (!this.#isRefused && !this.#isOver.signal.aborted) this.giveUp(error);
    }
  }
  async head(): ReturnType<typeof headIn> {
    return headIn(await Promise.race([ask(`fetchhead/${this.#name}`), this.#ended.promise]));
  }
  /** Nothing in it is the end. */
  async #more(): Promise<Uint8Array<ArrayBuffer>> {
    const more = await Promise.race([ask(`fetchmore/${this.#name}`), this.#ended.promise]);
    return new Uint8Array(await more.arrayBuffer());
  }
  body(): ReadableStream<Uint8Array<ArrayBuffer>> {
    const end = (): void => {
      unread.unregister(this);
      this.end();
    };
    const pull = async (
      controller: ReadableStreamDefaultController<Uint8Array<ArrayBuffer>>,
    ): Promise<void> => {
      try {
        const bytes = await this.#more();
        if (bytes.byteLength > 0) {
          controller.enqueue(bytes);
          return;
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      }
      end();
    };
    // Not the stream: a web view may let go of that while `arrayBuffer()` still reads it. What gives the pieces stays until then
    unread.register(pull, this.#number, this);
    // Nothing is asked for before somebody reads
    return new ReadableStream<Uint8Array<ArrayBuffer>>({ pull, cancel: end }, { highWaterMark: 0 });
  }
}

/** One question and its answer, wherever that leads. */
async function once(wanted: Wanted, isRedirected: boolean): Promise<Response> {
  const { url, method, headers, body, signal } = wanted;
  signal?.throwIfAborted();
  const address = url.href.replace(/#.*$/u, '');
  const whole = body instanceof ReadableStream ? null : body;
  const size = whole === null ? null : sizeOf(whole);
  const isSmall = size !== null && size <= PIECE;
  const line = JSON.stringify({
    load: LOAD,
    url: address,
    method,
    headers: [...headers],
    body: body === null ? 'nothing' : isSmall ? 'whole' : { pieces: size },
  });
  // As memory: the web view of a Mac gives the window no body that is a Blob
  const question =
    isSmall && whole !== null ? joined(`${line}\n`, await partOf(whole, 0, PIECE)) : line;
  const exchange = new Exchange(await fetchNumberIn(await ask('fetch', question)), signal);
  if (body !== null && !isSmall) void exchange.send(body);
  try {
    const head = await exchange.head();
    const about = { url: address, isRedirected };
    if (method !== 'HEAD' && ![204, 205, 304].includes(head.status))
      return new Answer(exchange.body(), head, about);
    // It never has one
    exchange.end();
    return new Answer(null, head, about);
  } catch (error) {
    exchange.end();
    throw error;
  }
}

/** https://fetch.spec.whatwg.org/#http-redirect-fetch */
async function follow(wanted: Wanted, left = MOST): Promise<Response> {
  const answer = await once(wanted, left < MOST);
  const { url, method, headers, body, redirect } = wanted;
  const { status } = answer;
  const to = answer.headers.get('location');
  if (redirect === 'manual' || to === null || ![301, 302, 303, 307, 308].includes(status))
    return answer;
  await answer.body?.cancel();
  if (redirect === 'error') throw new TypeError(`${url.origin} leads to another address`);
  if (left === 0) throw new TypeError(`${url.origin} leads on and on`);
  const next = new URL(to, url);
  const becomesGet =
    status === 303 ? method !== 'GET' && method !== 'HEAD' : status < 303 && method === 'POST';
  if (!becomesGet && body instanceof ReadableStream)
    throw new TypeError('a stream was sent, and cannot be sent again to another address');
  const others = new Headers(headers);
  if (becomesGet)
    ['content-encoding', 'content-language', 'content-location', 'content-type'].forEach((name) =>
      others.delete(name),
    );
  // They are for that server, and not for the next one
  if (next.origin !== url.origin)
    ['authorization', 'cookie'].forEach((name) => others.delete(name));
  return follow(
    {
      ...wanted,
      url: next,
      headers: others,
      ...(becomesGet ? { method: 'GET', body: null } : {}),
    },
    left - 1,
  );
}

export async function appFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const given = input instanceof Request ? input : undefined;
  const url = new URL(input instanceof Request ? input.url : input, location.href);
  // What is in the app itself
  if (url.protocol === location.protocol && url.host === location.host) return fetch(input, init);

  // It looks at the method, and writes it as it is sent
  const { method } = new Request(location.href, { method: init.method ?? given?.method ?? 'GET' });
  const hasNone = method === 'GET' || method === 'HEAD';
  let body = init.body ?? null;
  if (body === null && given !== undefined && !hasNone) {
    // Nothing says whether it was made of a stream, so all of it is read first
    const whole = await given.blob();
    if (whole.size > 0) body = whole;
  }
  if (body !== null && hasNone) throw new TypeError(`${method} cannot have a body`);
  const headers = new Headers(init.headers ?? given?.headers);
  let sent: Wanted['body'] = null;
  if (body instanceof ReadableStream) sent = body;
  else if (body !== null) {
    const form = body instanceof FormData ? blobOf(body) : body;
    // It knows what each kind is sent as. Only what is small goes through it, for it makes a copy of a file
    const whole = new Response(form instanceof Blob ? form.slice(0, 0, form.type) : form);
    const type = whole.headers.get('content-type');
    if (type !== null && type !== '' && !headers.has('content-type'))
      headers.set('content-type', type);
    sent = form instanceof Blob ? form : new Uint8Array(await whole.arrayBuffer());
  }
  if (!headers.has('accept')) headers.set('accept', '*/*');
  if (!headers.has('user-agent')) headers.set('user-agent', navigator.userAgent);
  return follow({
    url,
    method,
    headers,
    body: sent,
    redirect: init.redirect ?? given?.redirect ?? 'follow',
    signal: init.signal ?? given?.signal ?? null,
  });
}
