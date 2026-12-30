/** Long work as a state (`src/page/task.ts`). */
import { expect, test } from 'bun:test';

import { createTask, type TaskState } from '../src/page/task';

const seen = <Value>(task: {
  subscribe: (listener: (state: TaskState<Value>) => void) => () => void;
}): [boolean, unknown, string | undefined][] => {
  const all: [boolean, unknown, string | undefined][] = [];
  task.subscribe(({ isRunning, value, error }) => {
    all.push([isRunning, value, error?.message]);
  });
  return all;
};

test('a value, a mistake, and the value before it', async () => {
  const task = createTask(async (_, text: string) => {
    await Bun.sleep(1);
    if (text === '') throw new Error('nothing');
    return text.length;
  });
  const all = seen(task);
  task.run('abc');
  await Bun.sleep(5);
  task.run('');
  await Bun.sleep(5);
  expect(all).toEqual([
    [false, undefined, undefined],
    [true, undefined, undefined],
    [false, 3, undefined],
    [true, 3, undefined],
    [false, 3, 'nothing'],
  ]);
  expect(task.get()).toBe(task.get());
});

test('an older result never comes after a newer one, also when the work does not listen to the signal', async () => {
  const signals: AbortSignal[] = [];
  const task = createTask(async (signal, time: number) => {
    signals.push(signal);
    await Bun.sleep(time);
    return time;
  });
  const all = seen(task);
  task.run(20);
  task.run(1);
  await Bun.sleep(40);
  expect(all.map(([, value]) => value)).toEqual([undefined, undefined, undefined, 1]);
  expect(signals.map(({ aborted }) => aborted)).toEqual([true, false]);
});

test('what React does in StrictMode: run, stop and run again', async () => {
  const task = createTask((signal, name: string) => {
    signal.throwIfAborted();
    return Promise.resolve(name);
  });
  task.run('one');
  task.stop();
  expect(task.get().isRunning).toBe(false);
  task.run('one');
  await Bun.sleep(1);
  expect(task.get()).toEqual({ isRunning: false, value: 'one', error: undefined });
  // Nothing runs, so nothing changes
  const before = task.get();
  task.stop();
  expect(task.get()).toBe(before);
});

test('each bit of a stream or of a generator is the value, and what is stopped is cancelled', async () => {
  let why = 'it goes on';
  const stream = createTask(
    () =>
      new ReadableStream<number>({
        start(into) {
          into.enqueue(1);
          into.enqueue(2);
        },
        cancel() {
          why = 'cancelled';
        },
      }),
  );
  const all = seen(stream);
  stream.run();
  await Bun.sleep(5);
  expect(all.at(-1)).toEqual([true, 2, undefined]);
  stream.stop();
  await Bun.sleep(1);
  expect(why).toBe('cancelled');
  expect(all.at(-1)).toEqual([false, 2, undefined]);

  const list = createTask(async function* list(_, count: number) {
    await Bun.sleep(1);
    yield [count];
    yield [count, count + 1];
  });
  const lists = seen(list);
  list.run(5);
  await Bun.sleep(5);
  expect(lists.slice(2)).toEqual([
    [true, [5], undefined],
    [true, [5, 6], undefined],
    [false, [5, 6], undefined],
  ]);
  const value: number[] | undefined = list.get().value;
  expect(value).toHaveLength(2);
});
