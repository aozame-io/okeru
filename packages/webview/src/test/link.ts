/** What stands between a test and the pages of its app: a small server that only this computer reaches, and only with a secret word. */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import { Acts, Choose, Done, heardIn, type LoadId, Next, type WindowId } from '../model/heard';
import type { Command } from './commands';
import { Page } from './page';

type Waiting = {
  readonly window: WindowId;
  readonly command: Command;
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
  /** It has found what it was to click, so that the page may well go away because of it. */
  acts: boolean;
};
type Loaded = { load: LoadId; response: ServerResponse | undefined };

/** Where the pages ask what they are to do. */
export class Link {
  /** The paths for each dialog that comes. */
  readonly chosen: string[][] = [];
  readonly #timeout: number;
  readonly #loaded = new Map<WindowId, Loaded>();
  readonly #queued = new Map<WindowId, Command[]>();
  readonly #waiting = new Map<number, Waiting>();
  readonly #fresh: Page[] = [];
  readonly #wanted: ((page: Page) => void)[] = [];
  #number = 0;
  #hasEnded = false;
  readonly server = createServer((request, response) => {
    void this.#try(request, response);
  });
  readonly #word = crypto.randomUUID();
  constructor(timeout: number) {
    this.#timeout = timeout;
  }
  async listen(): Promise<string> {
    const { promise, resolve } = Promise.withResolvers<undefined>();
    this.server.listen(0, '127.0.0.1', () => resolve(undefined));
    await promise;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 番号で待つサーバーの住所は、いつもこの形
    return `http://127.0.0.1:${String((this.server.address() as AddressInfo).port)}/${this.#word}`;
  }
  end(): void {
    this.#hasEnded = true;
    this.server.closeAllConnections();
    this.server.close();
    [...this.#waiting.keys()].forEach((number) => this.#leave(number, 'the app has ended'));
  }
  async window(): Promise<Page> {
    const [page] = this.#fresh.splice(0, 1);
    if (page !== undefined) return page;
    const { promise, resolve, reject } = Promise.withResolvers<Page>();
    this.#wanted.push(resolve);
    const timer = setTimeout(() => {
      this.#wanted.splice(this.#wanted.indexOf(resolve), 1);
      reject(new Error(`no window came within ${String(this.#timeout)} ms`));
    }, this.#timeout);
    try {
      return await promise;
    } finally {
      clearTimeout(timer);
    }
  }
  #send(window: WindowId, name: Command['name'], given: readonly unknown[]): Promise<unknown> {
    // Nobody is there any more to answer
    if (this.#hasEnded) return Promise.reject(new Error('the app has ended'));
    this.#number += 1;
    const command = { number: this.#number, name, given };
    const { promise, resolve, reject } = Promise.withResolvers<unknown>();
    this.#waiting.set(command.number, { resolve, reject, window, command, acts: false });
    this.#queued.get(window)?.push(command);
    this.#hand(window);
    return promise;
  }
  /** The page is gone, and will not say how it went. */
  #leave(number: number, why: string): void {
    const waiting = this.#waiting.get(number);
    this.#waiting.delete(number);
    if (waiting?.acts === true) waiting.resolve(undefined);
    else waiting?.reject(new Error(why));
  }
  /** Gives the page what it is to do, when it has asked and there is something. */
  #hand(window: WindowId): void {
    const loaded = this.#loaded.get(window);
    const queue = this.#queued.get(window);
    if (loaded?.response === undefined || queue === undefined) return;
    const command = queue.shift();
    if (command === undefined) return;
    loaded.response.writeHead(200).end(JSON.stringify(command));
    loaded.response = undefined;
  }
  #next({ id, load }: Next, response: ServerResponse): void {
    const before = this.#loaded.get(id);
    if (before === undefined) {
      this.#queued.set(id, []);
      const page = new Page((name, given) => this.#send(id, name, given));
      const wanted = this.#wanted.shift();
      if (wanted === undefined) this.#fresh.push(page);
      else wanted(page);
    } else if (before.load !== load) {
      const queue = this.#queued.get(id) ?? [];
      const begun = [...this.#waiting.values()].filter(
        ({ window, command }) => window === id && !queue.includes(command),
      );
      // What still looked for its part goes on in the new page. A function may have done its work already
      const [again, over] = [false, true].map((isOver) =>
        begun.filter(({ acts, command }) => (acts || command.name === 'evaluate') === isOver),
      );
      queue.unshift(...(again ?? []).map(({ command }) => command));
      over?.forEach(({ command: { number } }) => {
        this.#leave(number, 'the page went to another address before it was done');
      });
    }
    this.#loaded.set(id, { load, response });
    response.once('close', () => {
      const now = this.#loaded.get(id);
      if (now?.response !== response) return;
      now.response = undefined;
      // A page always waits for the next command, so this one is gone: what took it away is done
      [...this.#waiting].forEach(([number, { window, acts }]) => {
        if (window === id && acts) this.#leave(number, '');
      });
    });
    this.#hand(id);
  }
  async #try(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      await this.#answer(request, response);
    } catch (error) {
      if (!response.headersSent) response.writeHead(500);
      response.end();
      // For who wrote the test, and not for the page
      console.error('okeru-webview:', error);
    }
  }
  async #answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    response.setHeader('access-control-allow-origin', '*');
    const [, word, what] = (request.url ?? '').split('/');
    if (word !== this.#word) {
      response.writeHead(403).end();
      return;
    }
    if (what === 'next') {
      this.#next(await heardIn(Next, request), response);
      return;
    }
    if (what === 'acts') {
      const { number } = await heardIn(Acts, request);
      const waiting = this.#waiting.get(number);
      if (waiting !== undefined) waiting.acts = true;
      response.end();
      return;
    }
    if (what === 'done') {
      const { number, value, error } = await heardIn(Done, request);
      const waiting = this.#waiting.get(number);
      this.#waiting.delete(number);
      if (error === undefined) waiting?.resolve(value);
      else waiting?.reject(new Error(error));
      response.end();
      return;
    }
    if (what === 'choose') {
      const { several } = await heardIn(Choose, request);
      const paths = this.chosen.shift() ?? [];
      response.end(JSON.stringify(several ? paths : paths.slice(0, 1)));
      return;
    }
    response.writeHead(404).end();
  }
}
