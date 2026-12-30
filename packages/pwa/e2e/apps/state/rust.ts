/** `@okeru/helper` と同じ形の関数。短い言葉ほど、結果が遅く届く */
type CallOptions = { signal?: AbortSignal };
const says = { stopped: 0 };
Object.assign(globalThis, { says });

const wait = (time: number, { signal }: CallOptions = {}): Promise<void> =>
  new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const timer = setTimeout(resolve, time);
    signal?.addEventListener('abort', () => {
      says.stopped += 1;
      clearTimeout(timer);
      reject(signal.reason);
    });
  });
export async function lengthOf(word: string, options?: CallOptions): Promise<number> {
  await wait(400 - 100 * word.length, options);
  if (word === 'bad') throw new Error('not this one');
  return word.length;
}
export async function letters(
  word: string,
  options?: CallOptions,
): Promise<ReadableStream<string>> {
  await wait(1, options);
  let at = 0;
  return new ReadableStream({
    async pull(into) {
      await wait(20, options);
      at += 1;
      if (at <= word.length) into.enqueue(word.slice(0, at));
      else into.close();
    },
  });
}
