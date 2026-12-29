export type EveryOptions = {
  /** Milliseconds until the next try after one that failed. Left out, a minute, or the pause itself when that is shorter. */
  retry?: number;
  /** Milliseconds after which a try counts as failed, and its signal is aborted. Left out, it is the pause itself. */
  timeout?: number;
};

export type Job = {
  /** Does it now, and counts the pause from here. One that is under way is not started twice. Says whether it worked. */
  now: () => Promise<boolean>;
  stop: () => void;
};

const MINUTE = 60_000;

/** What went wrong, if anything. It ends with the signal, also when the task does not listen to it. */
async function attempt(
  task: (signal: AbortSignal) => unknown,
  signal: AbortSignal,
): Promise<{ cause: unknown } | undefined> {
  const ended = new Promise<never>((_resolve, reject) => {
    signal.addEventListener('abort', () => {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it is one of the errors below
      reject(signal.reason as DOMException);
    });
  });
  try {
    await Promise.race([ended, task(signal)]);
    return undefined;
  } catch (error) {
    return { cause: error };
  }
}

/**
 * Does something now and then again after each pause (in milliseconds), by the clock. A timer alone stands still while
 * the device sleeps, and then goes on with what was left of it. Here it is done as soon as the device is awake.
 */
export function every(
  pause: number,
  task: (signal: AbortSignal) => unknown,
  { retry = Math.min(pause, MINUTE), timeout = pause }: EveryOptions = {},
): Job {
  if (!(pause > 0 && retry > 0 && timeout > 0)) {
    throw new RangeError('okeru: every() takes milliseconds above 0');
  }
  if (typeof document === 'undefined') {
    return { now: () => Promise.resolve(false), stop: () => undefined };
  }
  let stopped = false;
  let running: { control: AbortController; done: Promise<boolean> } | undefined;
  /** What is waited for: the next round, or the end of the time that this one has */
  let from = 0;
  let wait = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const plan = (next: number): void => {
    from = Date.now();
    wait = next;
    tick();
  };
  const run = async (signal: AbortSignal): Promise<boolean> => {
    const error = await attempt(task, signal);
    running = undefined;
    if (stopped) return false;
    if (error !== undefined) console.warn('okeru: what every() does failed', error.cause);
    plan(error === undefined ? pause : retry);
    return error === undefined;
  };
  const start = (): Promise<boolean> => {
    const control = new AbortController();
    const done = run(control.signal);
    running = { control, done };
    plan(timeout);
    return done;
  };
  function tick(): void {
    clearTimeout(timer);
    if (stopped) return;
    const gone = Date.now() - from;
    // The clock was set back: nobody knows how long it has been
    if (gone >= wait || gone < 0) {
      if (running === undefined) void start();
      else running.control.abort(new DOMException('okeru: it took too long', 'TimeoutError'));
      return;
    }
    // Not longer than a minute, since the timer stands still while the device sleeps
    timer = setTimeout(tick, Math.min(wait - gone, MINUTE));
  }
  document.addEventListener('visibilitychange', tick);
  void start();

  return {
    now: () => (stopped ? Promise.resolve(false) : (running?.done ?? start())),
    stop() {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
      running?.control.abort(new DOMException('okeru: it was stopped', 'AbortError'));
    },
  };
}
