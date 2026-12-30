/** What the page does with `src/main.rs`. Each of these is sent to the page as it stands here, so it has all that it needs within it (../../rust.ts). */
/** `@okeru/helper`, which is made of `sample/rust`. All of these run in the page. */
type Call = (...values: unknown[]) => Promise<unknown>;
type On = (handler: (...values: never[]) => unknown) => () => void;
type Own = {
  helper: Record<string, Call> & Record<`on${string}`, On>;
  launchQueue: { setConsumer: (consumer: (launch: { files: object[] }) => void) => void };
  okeruWindow: { callHelper: Call };
};
export const call = async (name: string, ...values: unknown[]): Promise<unknown> => {
  const { helper } = globalThis as unknown as Own;
  try {
    return await helper[name]?.(...values);
  } catch (error) {
    return error instanceof Error ? `${error.name}: ${error.message}` : 'nothing';
  }
};
/** A test cannot hand it over as it is. */
export const notFinite = async (): Promise<unknown> => {
  const { helper } = globalThis as unknown as Own;
  try {
    return await helper['echo']?.({ text: '', longName: Number.NaN, picture: null });
  } catch (error) {
    return String(error);
  }
};
export const callOld = async (): Promise<unknown> => {
  try {
    return await (globalThis as unknown as Own).okeruWindow.callHelper('sum');
  } catch (error) {
    return error instanceof Error ? error.name : 'nothing';
  }
};
/** Bytes there and back, of each of these sizes. */
export const withBytes = async (sizes: number[]): Promise<unknown> => {
  const { helper } = globalThis as unknown as Own;
  const one = async (size: number): Promise<boolean> => {
    const data = new Uint8Array(size).map((_, at) => at * 7);
    const kept = new Uint8Array(data);
    const wanted = data.reduce((sum, value) => (sum + value) >>> 0, 0);
    const [sum, back] = [helper['sum']?.(data), helper['invert']?.(data)];
    // Whoever gave them may use them again at once
    data.fill(9);
    const other = (await back) as Uint8Array;
    return (
      (await sum) === wanted &&
      other.byteLength === size &&
      other.every((value, at) => value === 255 - (kept[at] ?? 0))
    );
  };
  return Promise.all(sizes.map(one));
};
export const withinValue = async (): Promise<unknown> => {
  const { helper } = globalThis as unknown as Own;
  const note = { text: 'a\n"牛乳"\u{2028}', longName: 2 ** 40, picture: new Uint8Array([1, 2]) };
  const back = (await helper['echo']?.(note)) as typeof note;
  return { ...back, picture: [...back.picture] };
};
export const readLaunched = async (): Promise<unknown> => {
  const { helper, launchQueue } = globalThis as unknown as Own;
  const files = await new Promise<object[]>((resolve) => {
    launchQueue.setConsumer((launch) => resolve(launch.files));
  });
  Object.assign(globalThis, { files });
  return helper['read']?.(files);
};
/** As if the page knew the number or the path of a file that nobody has given to it. */
export const readOther = async (): Promise<unknown> => {
  const { helper, files } = globalThis as unknown as Own & { files: { number: unknown }[] };
  const tried = async (number: unknown): Promise<unknown> => {
    const [file] = files;
    const other: unknown = Object.create(file ?? null, { number: { value: number } });
    try {
      return await helper['read']?.([other]);
    } catch (error) {
      return error instanceof Error ? error.name : 'nothing';
    }
  };
  return [await tried(99), await tried('/etc/passwd'), await tried({ path: '/etc/passwd' })];
};
export const streams = async (): Promise<unknown> => {
  const { helper } = globalThis as unknown as Own;
  const all = async (stream: unknown): Promise<unknown[]> => {
    const reader = (stream as ReadableStream<unknown>).getReader();
    const next = async (before: unknown[]): Promise<unknown[]> => {
      const { done, value } = await reader.read();
      return done ? before : next([...before, value]);
    };
    return next([]);
  };
  const text = new Blob(['hello']).stream();
  const flipped = (await helper['flip']?.(text)) as ReadableStream<Uint8Array>;
  const back = (await helper['flip']?.(flipped)) as ReadableStream<Uint8Array>;
  const failing = async (): Promise<unknown> => all(await helper['steps']?.(2, true));
  return {
    twice: await new Response(back).text(),
    length: await helper['length']?.(new Blob([new Uint8Array(20_000_000)]).stream()),
    steps: await all(await helper['steps']?.(2, false)),
    failed: await failing().catch(String),
  };
};
/** The signal of the call ends a stream in what it gave, too, and `for await` is there in every web view. */
export const signalled = async (): Promise<unknown> => {
  const { helper } = globalThis as unknown as Own;
  const stop = new AbortController();
  const given = await helper['countInside']?.(1e9, { signal: stop.signal });
  const { all: stream } = given as { all: ReadableStream };
  let count = 0;
  try {
    // oxlint-disable-next-line no-restricted-syntax -- この書き方がどこでも使えるのを見る
    for await (const _ of stream) {
      count += 1;
      if (count === 3) stop.abort(new Error('enough'));
    }
    return 'it came to its end';
  } catch (error) {
    return [count, String(error)];
  }
};
/** Who sends waits for who reads, in both directions, and hears when nobody reads any more. */
export const slow = async (): Promise<unknown> => {
  const { helper } = globalThis as unknown as Own;
  const pause = (time: number): Promise<void> =>
    new Promise((resolve) => {
      setTimeout(resolve, time);
    });
  const stream = (await helper['countUp']?.(1e9)) as ReadableStream<Uint8Array>;
  const reader = stream.getReader();
  await reader.read();
  await pause(300);
  const sent = Number(await helper['howMuch']?.());
  await reader.cancel();
  await pause(100);
  const after = Number(await helper['howMuch']?.());
  let count = 0;
  let why: unknown;
  const endless = new ReadableStream({
    pull(into) {
      count += 1;
      into.enqueue(new Uint8Array(1_000_000).fill(count));
    },
    cancel(reason) {
      why = reason;
    },
  });
  const first = (await helper['first']?.(endless)) as Uint8Array;
  await pause(100);
  return {
    isHeld: sent > 0 && sent < 5e7,
    isStopped: after < 1e9,
    first: [...first],
    isFew: count < 60,
    isCancelled: why instanceof Error,
  };
};
export const stopping = async (): Promise<unknown> => {
  const { helper } = globalThis as unknown as Own;
  const control = new AbortController();
  const asked = helper['wait']?.(5000, { signal: control.signal });
  setTimeout(() => control.abort(new Error('enough')), 50);
  const why = await asked?.catch(String);
  await new Promise((resolve) => {
    setTimeout(resolve, 100);
  });
  return [why, await helper['howManyStopped']?.()];
};
/** Rust calls the page. */
export const calledBack = async (): Promise<unknown> => {
  const { helper } = globalThis as unknown as Own;
  const note = { text: '123456789', longName: null, picture: null };
  const before = await helper['shortenTwice']?.(note).catch(String);
  const end = helper['onShorten']?.((one: typeof note, most: number) => ({
    ...one,
    text: `${one.text.slice(0, most)}!`,
  }));
  const during = await helper['shortenTwice']?.(note);
  end?.();
  helper['onShorten']?.(() => Promise.reject(new Error('not today')));
  const failed = await helper['shortenTwice']?.(note).catch(String);
  const told: string[] = [];
  const both = new Promise<void>((resolve) => {
    helper['onTell']?.((text: string) => {
      told.push(text);
      if (told.length === 2) resolve();
    });
  });
  // Another part of the page hears it, too, until it is gone
  const other: string[] = [];
  const leave = helper['onTell']?.((text: string) => {
    other.push(text);
    leave?.();
  });
  await helper['tellLater']?.();
  await both;
  helper['onLoad']?.((name: string) => new Blob([name.repeat(1000)]).stream());
  return { before, during, failed, told, other, loaded: await helper['loadFromPage']?.('abc') };
};
/** What the helper does for a page that goes, it hears of. */
export const waitAndGo = (): void => {
  void (globalThis as unknown as Own).helper['stay']?.();
  void (globalThis as unknown as Own).helper['wait']?.(20_000);
  setTimeout(() => location.reload(), 200);
};
export const many = async (count: number): Promise<boolean> => {
  const { helper } = globalThis as unknown as Own;
  const all = Array.from({ length: count }, async (_, at) =>
    helper['sum']?.(new Uint8Array([at, 1])),
  );
  const sums = await Promise.all(all);
  return sums.every((sum, at) => sum === (at % 256) + 1);
};
/** The page answers what a helper has asked that is not there any more, while the next one waits for its own answer. */
export const answerLate = async (): Promise<unknown> => {
  const { helper } = globalThis as unknown as Own;
  const note = { text: '', longName: null, picture: null };
  const texts = ['late', 'new', 'newer'];
  helper['onShorten']?.(async () => {
    const text = texts.shift();
    await new Promise((resolve) => {
      setTimeout(resolve, text === 'late' ? 800 : 1200);
    });
    return { ...note, text };
  });
  const [ended] = await Promise.allSettled([helper['askAndEnd']?.()]);
  return [
    ended.status === 'rejected' && String(ended.reason),
    await helper['shortenTwice']?.(note),
  ];
};
/** Nobody takes these bytes any more. The page is not to stand still when they come. */
export const leaveBytes = async (): Promise<unknown> => {
  const { helper } = globalThis as unknown as Own;
  const control = new AbortController();
  const asked = helper['invert']?.(new Uint8Array(20_000_000), { signal: control.signal });
  setTimeout(() => control.abort(new Error('enough')), 5);
  await asked?.catch(String);
  let longest = 0;
  let before = performance.now();
  const timer = setInterval(() => {
    longest = Math.max(longest, performance.now() - before);
    before = performance.now();
  }, 10);
  await new Promise((resolve) => {
    setTimeout(resolve, 1500);
  });
  clearInterval(timer);
  return longest < 1000;
};
export const twice = async (): Promise<unknown> => {
  const { helper } = globalThis as unknown as Own;
  const stream = new Blob(['a']).stream();
  const [is] = await Promise.allSettled([helper['echo']?.([stream, stream])]);
  return is.status === 'rejected' && String(is.reason);
};
/** The Rust of the page does it (`sample/rustPage`), with the files that the app was opened with. */
export const tried = async (what: string): Promise<unknown> => {
  const { tryIt, files } = globalThis as unknown as {
    tryIt: (what: string, files: object[]) => Promise<string>;
    files: object[];
  };
  return tryIt(what, files);
};
