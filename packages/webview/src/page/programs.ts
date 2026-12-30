/** Programs of the computer, and terminals. The window runs them (`host/src/programs/`), and looks whether the app may do so. */
import { jsonIn } from '../../../core/src/shape';
import { ask } from './ask';
import { numberOf, wrong } from './given';

/** Whether the app has said that it runs any. */
declare const RUNS: boolean;

/** A file or folder that the person has chosen stands for where it is, which the page does not know. */
export type Argument = string | FileSystemHandle;
export type CommandOptions = {
  /** Where it runs. Without it, that is the home folder of the person. */
  cwd?: Argument;
  /** Besides what the app itself has. */
  env?: Readonly<Record<string, string>>;
};
type Ended = {
  /** What it ended with: 0 when all went well. `undefined` when it was stopped. */
  readonly code: number | undefined;
};
type Running = {
  /** Text goes in as UTF-8. */
  readonly input: WritableStream<string | Uint8Array>;
  /** It waits while you do not read, and so does the program after a while. */
  readonly output: ReadableStream<Uint8Array<ArrayBuffer>>;
  readonly ended: Promise<Ended>;
  /** Ends it, with all that it has begun itself. `ended` tells when that is done. */
  readonly stop: () => Promise<void>;
};
export type RunningCommand = Running & {
  /** Read this too, or `cancel()` it. */
  readonly errors: ReadableStream<Uint8Array<ArrayBuffer>>;
};
export type TerminalOptions = CommandOptions & {
  /** In letters. */
  columns?: number;
  rows?: number;
  /** Without it, the shell of the person. */
  program?: string;
  args?: readonly Argument[];
};
export type Terminal = Running & {
  readonly resize: (columns: number, rows: number) => Promise<void>;
};
export type RunOptions = CommandOptions & {
  /** What it reads. Without it, that is empty. */
  input?: string | Uint8Array;
  /** Stops it. */
  signal?: AbortSignal;
  /** In which letters it writes, such as `shift_jis` for some programs of Windows. Without it, UTF-8. */
  encoding?: string;
};
export type Result = Ended & {
  readonly output: string;
  readonly errors: string;
};
type What = { program?: string; shell?: string; args?: readonly Argument[]; terminal?: object };

/** The window stops what the page before this one began. One that comes back as it was (`pageshow`) is a new one to it. */
let page = '';
const arrive = (): void => {
  page = Array.from(crypto.getRandomValues(new Uint32Array(4)), String).join('-');
  void ask('page', JSON.stringify(page));
};
if (RUNS) {
  arrive();
  addEventListener('pageshow', (event) => {
    if ('persisted' in event && event.persisted === true) arrive();
  });
}

/** By which the window knows a program. */
async function numberIn(answer: Response): Promise<number> {
  const number = await jsonIn(answer);
  if (typeof number !== 'number') throw wrong();
  return number;
}
/** What a program ended with, or nothing when it was stopped. */
async function codeIn(answer: Response): Promise<number | undefined> {
  const code = await jsonIn(answer);
  if (code === null) return undefined;
  if (typeof code !== 'number') throw wrong();
  return code;
}

const partOf = (part: Argument): unknown =>
  typeof part === 'string' ? part : { file: numberOf(part) };

/** Whoever wants to know what went wrong hears of it elsewhere. */
async function quietly(task: () => Promise<unknown>): Promise<void> {
  try {
    await task();
  } catch {
    // The program has ended, or the page goes
  }
}
/** Asks for one part after the other, each when somebody wants it. */
function streamOf(question: () => Promise<Response>): ReadableStream<Uint8Array<ArrayBuffer>> {
  const next = async (): Promise<Uint8Array<ArrayBuffer>> => {
    const answer = await question();
    return new Uint8Array(await answer.arrayBuffer());
  };
  /** Nobody reads it any more, and the program is to go on. */
  const passOver = async (): Promise<void> => {
    const part = await next();
    if (part.length > 0) return passOver();
  };
  return new ReadableStream(
    {
      async pull(into) {
        const part = await next();
        if (part.length === 0) into.close();
        else into.enqueue(part);
      },
      cancel() {
        void quietly(passOver);
      },
    },
    { highWaterMark: 0 },
  );
}

async function endOf(name: string): Promise<Ended> {
  return { code: await codeIn(await ask(`end/${name}`)) };
}
async function begin(
  what: What,
  { cwd, env = {} }: CommandOptions,
): Promise<{ number: number; running: Running }> {
  const sent = {
    ...what,
    page,
    args: (what.args ?? []).map(partOf),
    env,
    ...(cwd === undefined ? {} : { folder: partOf(cwd) }),
  };
  const number = await numberIn(await ask('run', JSON.stringify(sent)));
  const name = String(number);
  const running = {
    input: new WritableStream<string | Uint8Array>({
      // The next one comes only when the program has this one, so they stay in order
      async write(part) {
        await ask(`type/${name}`, typeof part === 'string' ? part : new Uint8Array(part));
      },
      async close() {
        // The input of a terminal ends with it
        if (what.terminal === undefined) await ask(`finish/${name}`);
      },
    }),
    output: streamOf(() => ask(`output/${name}`)),
    ended: endOf(name),
    async stop() {
      await ask(`stop/${name}`);
    },
  };
  // Whoever does not look at it is not to hear of it as an error that nobody caught
  void quietly(() => running.ended);
  return { number, running };
}

export async function startCommand(
  program: string,
  args: readonly Argument[] = [],
  options: CommandOptions = {},
): Promise<RunningCommand> {
  const { number, running } = await begin({ program, args }, options);
  return { ...running, errors: streamOf(() => ask(`errors/${String(number)}`)) };
}

async function textOf(from: ReadableStream<Uint8Array<ArrayBuffer>>, as: string): Promise<string> {
  const bytes = await new Response(from).arrayBuffer();
  return new TextDecoder(as).decode(bytes);
}
async function runToEnd(
  what: What,
  { input = '', signal, encoding = 'utf8', ...options }: RunOptions,
): Promise<Result> {
  signal?.throwIfAborted();
  const { number, running } = await begin(what, options);
  const stop = (): void => void quietly(running.stop);
  signal?.addEventListener('abort', stop, { once: true });
  // It may have come while the window began it
  if (signal?.aborted === true) stop();
  const give = async (): Promise<void> => {
    const writer = running.input.getWriter();
    if (input.length > 0) await writer.write(input);
    await writer.close();
  };
  // A program does not have to read it all
  void quietly(give);
  const [output, errors, { code }] = await Promise.all([
    textOf(running.output, encoding),
    textOf(
      streamOf(() => ask(`errors/${String(number)}`)),
      encoding,
    ),
    running.ended,
  ]);
  signal?.removeEventListener('abort', stop);
  signal?.throwIfAborted();
  return { code, output, errors };
}
export const runCommand = (
  program: string,
  args: readonly Argument[] = [],
  options: RunOptions = {},
): Promise<Result> => runToEnd({ program, args }, options);
export const runInShell = (line: string, options: RunOptions = {}): Promise<Result> =>
  runToEnd({ shell: line }, options);

export async function openTerminal({
  columns = 80,
  rows = 24,
  program,
  args = [],
  ...options
}: TerminalOptions = {}): Promise<Terminal> {
  const what = { ...(program === undefined ? {} : { program }), args, terminal: { columns, rows } };
  const { number, running } = await begin(what, options);
  return {
    ...running,
    async resize(wide, high) {
      await ask(`terminal/${String(number)}`, JSON.stringify({ columns: wide, rows: high }));
    },
  };
}
