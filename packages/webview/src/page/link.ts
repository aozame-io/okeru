/**
 * The functions of a helper that is written with the crate `okeru` (`rust/`), and the functions of the page that it calls. Both sides
 * send frames (`rust/src/wire.rs`), by way of the window (`host/src/link.rs`): three numbers of 32 bits, which are the page and the
 * lengths of what follows, then a head in JSON, and then a body that begins with JSON and goes on with bytes.
 *
 * Each frame goes with a question of its own, several at once. What comes the other way is asked for again and again.
 */
import { jsonIn } from '../../../pwa/src/shape';
import { ask } from './ask';
import { type Bytes, errorOf, framed, framesIn, type Head } from './link/frames';
import { cancelAll, letGo, Receiving, stopOf } from './link/receiving';
import { type Give, quietly, Sending } from './link/sending';

declare const LINKED: boolean;

export type CallOptions = { signal?: AbortSignal | undefined };
type Values = readonly unknown[];
type Handler = (values: unknown[]) => unknown;

type Waiting = PromiseWithResolvers<unknown> & { turn: number };

/**
 * The functions of the page that the helper may call, by their names. They stay when the helper begins anew. What gives something is
 * asked of the last one, and what only tells something is told to all: several parts of a page may show it.
 */
const handlers = new Map<string, { run: Handler; hearsAll: boolean }[]>();
async function handled(name: string, given: unknown): Promise<unknown> {
  const all = handlers.get(name) ?? [];
  const last = all.at(-1);
  if (last === undefined) {
    cancelAll(given);
    throw new Error(`the page has not said what ${name} does`);
  }
  if (!last.hearsAll) return last.run(listOf(given));
  await Promise.all(all.map(({ run }) => run(listOf(given))));
  return undefined;
}

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
async function openLink(): Promise<number> {
  const number = await jsonIn(await ask('linkopen'));
  if (typeof number !== 'number') throw new TypeError('the window gave no number');
  return number;
}
/**
 * Whether the window may not have this frame, or the page not what came with it. All frames have their turn, so the others would wait
 * for it for ever. Any other mistake is the window's own word about this one frame.
 */
const isLost = (error: unknown): boolean =>
  !(error instanceof DOMException) || ['NetworkError', 'VersionError'].includes(error.name);
/** With one helper, until the window says that this page is closed. */
class Link {
  isOver = false;
  readonly #number = openLink();
  #turn = 0;
  readonly #calls = new Map<number, Waiting>();
  readonly #sending = new Sending((frame) => this.#send(frame));
  readonly #receiving = new Receiving((head) => {
    this.#sending.say(head);
  });
  #isListening = false;
  /** The number of the answer that is read next, and what has come before its turn. */
  #heard = 0;
  readonly #early = new Map<number, Bytes>();
  constructor() {
    // Whoever calls hears of it
    void quietly(this.#number);
  }

  // ---- To the helper

  #send(frame: Bytes, how: 'call' | 'send' = 'send'): ReturnType<Give> {
    const turn = this.#turn;
    this.#turn += 1;
    const send = async (): Promise<void> => {
      try {
        const place = `${String(await this.#number)}-${String(turn)}`;
        // With a call comes what the window has for the page by then, which mostly is the answer to it
        const answer = await (how === 'send'
          ? ask(`linksend/${place}`, frame)
          : ask(`linkcall/${place}`, frame));
        this.#take(new Uint8Array(await answer.arrayBuffer()));
      } catch (error) {
        if (isLost(error)) this.#end(error);
        throw error;
      }
    };
    return { turn, sent: send() };
  }
  async call(name: string, values: Values, { signal }: CallOptions = {}): Promise<unknown> {
    signal?.throwIfAborted();
    void this.#listen();
    const { packed, body, begin } = this.#sending.pack(values);
    const id = this.#sending.next();
    const { turn, sent } = this.#send(framed({ kind: 'call', id, name, packed }, body), 'call');
    const waiting = { ...Promise.withResolvers<unknown>(), turn };
    this.#calls.set(id, waiting);
    const rooms = begin(turn);
    const isOver = (): boolean => {
      const isKnown = this.#calls.delete(id);
      if (isKnown)
        rooms.forEach((room) => {
          room.close();
        });
      return isKnown;
    };
    const stop = (): void => {
      if (!isOver()) return;
      this.#sending.say({ kind: 'stop', id });
      waiting.reject(signal?.reason);
    };
    signal?.addEventListener('abort', stop, { once: true });
    const taken = async (): Promise<void> => {
      try {
        await sent;
      } catch (error) {
        // Such as a file that the person has not given. It has not come to the helper then
        if (isOver()) waiting.reject(error);
      }
    };
    void taken();
    try {
      const value = await waiting.promise;
      // As with `fetch()`, it also ends what is still coming
      const end = stopOf(value);
      if (end !== undefined)
        signal?.addEventListener('abort', () => end(signal.reason), { once: true });
      return value;
    } finally {
      signal?.removeEventListener('abort', stop);
    }
  }

  // ---- From the helper

  /** Until the page or the window is gone. */
  async #listen(): Promise<void> {
    if (this.#isListening) return;
    this.#isListening = true;
    try {
      const number = await this.#number;
      // oxlint-disable-next-line no-restricted-syntax, typescript/no-unnecessary-condition -- 窓が断るまで、ずっと聞く
      while (true) {
        // oxlint-disable-next-line no-await-in-loop -- 同上
        const answer = await ask(`linkmore/${String(number)}`);
        // oxlint-disable-next-line no-await-in-loop -- 同上
        this.#take(new Uint8Array(await answer.arrayBuffer()));
      }
    } catch (error) {
      this.#end(error);
    }
  }
  /** The next call begins another. */
  #end(why: unknown): void {
    this.isOver = true;
    this.#lose(Infinity, why instanceof Error ? why : new Error(String(why)));
  }
  /** Several questions are open at once, so the answers are put in order: each frame has its number. */
  #take(came: Bytes): void {
    if (came.byteLength === 0) return;
    this.#early.set(new DataView(came.buffer).getUint32(0, true), came);
    let next = this.#early.get(this.#heard);
    // oxlint-disable-next-line no-restricted-syntax -- 先に着いて待っていたものも、順に読む
    while (next !== undefined) {
      this.#early.delete(this.#heard);
      this.#read(next);
      next = this.#early.get(this.#heard);
    }
  }
  #read(all: Bytes): void {
    const frames = framesIn(all);
    this.#heard = (this.#heard + frames.length) % 2 ** 32;
    frames.forEach(({ head, body }) => {
      if (head !== undefined) this.#hear(head, body);
    });
  }
  #hear(head: Head, body: Bytes): void {
    if (head.kind === 'ended')
      this.#lose(head.until, new DOMException(head.why, 'InvalidStateError'));
    else if (head.kind === 'call')
      void this.#answer(head.id, head.name, this.#receiving.unpack(head.packed, body));
    else if (head.kind === 'answer')
      void this.#answered(head.id, this.#receiving.unpack(head.packed, body));
    else if (head.kind === 'fail') this.#waiting(head.id)?.reject(new Error(head.error));
    else if (head.kind === 'data') this.#receiving.data(head.id, head.packed, body);
    else if (head.kind === 'end') this.#receiving.end(head.id, head.error);
    else if (head.kind === 'taken') this.#sending.taken(head.id, head.bytes);
    else if (head.kind === 'cancel') this.#sending.close(head.id);
  }
  #waiting(id: number): Waiting | undefined {
    const waiting = this.#calls.get(id);
    this.#calls.delete(id);
    return waiting;
  }
  async #answered(id: number, value: Promise<unknown>): Promise<void> {
    const waiting = this.#waiting(id);
    // Also when nobody waits for it any more, so that the streams in it are let go of
    if (waiting === undefined) await letGo(value);
    else waiting.resolve(value);
  }
  /** The helper calls a function of the page. */
  async #answer(id: number, name: string, values: Promise<unknown>): Promise<void> {
    try {
      const { packed, body, begin } = this.#sending.pack(await handled(name, await values));
      const { turn, sent } = this.#send(framed({ kind: 'answer', id, packed }, body));
      const rooms = begin(turn);
      try {
        await sent;
      } catch (error) {
        rooms.forEach((room) => {
          room.close();
        });
        throw error;
      }
    } catch (error) {
      this.#sending.say({ kind: 'fail', id, error: errorOf(error) });
    }
  }
  /** Nothing more comes to what was sent up to this turn. */
  #lose(until: number, why: Error): void {
    this.#calls.forEach((waiting, id) => {
      if (waiting.turn > until) return;
      this.#calls.delete(id);
      waiting.reject(why);
    });
    // All of these are from the one that has ended: nothing of the next one comes before this
    this.#receiving.lose(why);
    this.#sending.lose(until);
  }
}
let link: Link | undefined;
const linkOfNow = (): Link => {
  if (link === undefined || link.isOver) link = new Link();
  return link;
};
export const helper = LINKED
  ? {
      call: (name: string, values: Values, options?: CallOptions): Promise<unknown> =>
        linkOfNow().call(name, values, options),
      /** Gives what ends it. The function gets all values as one list, for one in Rust cannot take any number (`rust/src/web.rs`). */
      onList(name: string, run: Handler, hearsAll = false): () => void {
        const own = { run, hearsAll };
        handlers.set(name, [...(handlers.get(name) ?? []), own]);
        return () => {
          handlers.set(name, handlers.get(name)?.filter((one) => one !== own) ?? []);
        };
      },
    }
  : undefined;
// At once, so that the helper hears that the page before is gone
if (LINKED) linkOfNow();
