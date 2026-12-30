/** Long work as a state that a page can show: whatever framework draws it, in the form that `startPwa()` has. */

export type TaskState<Value> = {
  isRunning: boolean;
  /** The last one that came. It stays while the next work runs, so that nothing flickers. */
  value: Value | undefined;
  /** Why the last work failed. */
  error: Error | undefined;
};
export type Task<Given extends unknown[], Value> = {
  get: () => TaskState<Value>;
  /** Calls the listener now and on every change (the contract of a Svelte store). Returns the way to stop. */
  subscribe: (listener: (state: TaskState<Value>) => void) => () => void;
  /** Begins the work. What still runs is stopped, so an older result never comes after a newer one. */
  run: (...given: Given) => void;
  /** The value stays. */
  stop: () => void;
};
/** What comes bit by bit gives each bit as the value. */
type ValueOf<Result> =
  Result extends ReadableStream<infer Piece>
    ? Piece
    : Result extends AsyncIterable<infer Piece>
      ? Piece
      : Result;

type Pieces = {
  next: () => Promise<{ done?: boolean | undefined; value?: unknown }>;
  end: () => unknown;
};
/** Not every browser has `for await` for a stream. */
function piecesOf(result: unknown): Pieces | undefined {
  if (result instanceof ReadableStream) {
    const reader = result.getReader();
    return { next: () => reader.read(), end: () => reader.cancel() };
  }
  if (typeof result !== 'object' || result === null || !(Symbol.asyncIterator in result))
    return undefined;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it says so itself
  const pieces = (result as AsyncIterable<unknown>)[Symbol.asyncIterator]();
  return { next: () => pieces.next(), end: () => pieces.return?.() };
}
/** Nobody waits for it, and nobody has to hear that it could not be ended. */
async function quietly(end: () => unknown): Promise<void> {
  try {
    await end();
  } catch {
    // It has ended
  }
}

/** `work` gets a signal first, to hand on to `fetch()` or to a function in Rust. */
export function createTask<Given extends unknown[], Result>(
  work: (signal: AbortSignal, ...given: Given) => Result,
): Task<Given, ValueOf<Awaited<Result>>> {
  type Value = ValueOf<Awaited<Result>>;
  const listeners = new Set<(state: TaskState<Value>) => void>();
  let state: TaskState<Value> = { isRunning: false, value: undefined, error: undefined };
  let now: AbortController | undefined;
  const set = (change: Partial<TaskState<Value>>): void => {
    state = { ...state, ...change };
    listeners.forEach((listener) => {
      listener(state);
    });
  };
  const go = async (own: AbortController, given: Given): Promise<void> => {
    /** Only while nothing newer runs. */
    const say = (change: Partial<TaskState<Value>>): void => {
      if (now !== own) return;
      if (change.isRunning === false) now = undefined;
      set(change);
    };
    try {
      const result: unknown = await work(own.signal, ...given);
      const pieces = piecesOf(result);
      if (pieces === undefined) {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `piecesOf` has looked
        say({ value: result as Value, isRunning: false });
        return;
      }
      const end = (): void => void quietly(pieces.end);
      own.signal.addEventListener('abort', end, { once: true });
      if (own.signal.aborted) end();
      let next = await pieces.next();
      // oxlint-disable-next-line no-restricted-syntax -- 届いたものを順に見せる
      while (next.done !== true && !own.signal.aborted) {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 同じく、型のとおりに届く
        say({ value: next.value as Value });
        // oxlint-disable-next-line no-await-in-loop -- 同上
        next = await pieces.next();
      }
      say({ isRunning: false });
    } catch (error) {
      say({ isRunning: false, error: error instanceof Error ? error : new Error(String(error)) });
    }
  };
  const stop = (): void => {
    const before = now;
    now = undefined;
    before?.abort();
    if (before !== undefined) set({ isRunning: false });
  };
  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => {
        listeners.delete(listener);
      };
    },
    run(...given) {
      now?.abort();
      const own = new AbortController();
      now = own;
      set({ isRunning: true, error: undefined });
      void go(own, given);
    },
    stop,
  };
}
