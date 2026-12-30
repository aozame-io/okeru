/* oxlint-disable no-console -- 答えは標準出力に書く */
/** A helper as somebody may write it. `tests/helper.ts` makes a program of it. */
import { createInterface } from 'node:readline';

type Question = { id: number; name: string; value: unknown; files: string[] };
const works: Record<string, (question: Question) => unknown> = {
  echo: ({ value }) => value,
  who: () => process.pid,
  read: ({ files }) => Promise.all(files.map((path) => Bun.file(path).text())),
  async wait({ value }) {
    await Bun.sleep(Number(value));
    return value;
  },
  /** As one in Rust that panics. */
  panic() {
    console.error("thread 'main' (7) panicked at src/main.rs:4:9:\nhelper words");
    // oxlint-disable-next-line unicorn/no-process-exit -- 落ちたときを試す
    process.exit(101);
  },
  // oxlint-disable-next-line unicorn/no-process-exit -- 途中で終わったときを試す
  end: () => process.exit(3),
};

async function answer(line: string): Promise<void> {
  const question = JSON.parse(line) as Question;
  const { id, name } = question;
  try {
    const work = works[name];
    if (work === undefined) throw new Error(`there is no ${name}`);
    console.log(JSON.stringify({ id, value: await work(question) }));
  } catch (error) {
    console.log(JSON.stringify({ id, error: error instanceof Error ? error.message : 'no' }));
  }
}

console.log('this is no answer');
createInterface({ input: process.stdin }).on('line', (line) => void answer(line));
