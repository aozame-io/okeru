/** Runs programs of the system, and gives what they said. */
import { spawn } from 'node:child_process';
import { setTimeout as pause } from 'node:timers/promises';

export type Ran = { code: number | null; out: string; error: string };
type Given = {
  /** Written to the program. What is secret goes here or into `env`: everyone on the computer can see the arguments. */
  input?: string;
  env?: Readonly<Record<string, string>>;
};

/** What the certificates and the key of the updates are kept in on a server. Only the program that needs one gets it, by `env`. */
const SECRET = /^OKERU_(?:APPLE_|WINDOWS_|UPDATE_KEY)/iu;

function read(stream: NodeJS.ReadableStream): string[] {
  const said: string[] = [];
  stream.setEncoding('utf8').on('data', (text: string) => {
    said.push(text);
  });
  return said;
}

/** It does not throw for a program that failed, but for one that is not there. */
export async function ran(
  program: string,
  args: readonly string[],
  { input = '', env = {} }: Given = {},
): Promise<Ran> {
  const usual = Object.entries(process.env).filter(([name]) => !SECRET.test(name));
  const child = spawn(program, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...Object.fromEntries(usual), ...env },
  });
  const [out, error] = [read(child.stdout), read(child.stderr)];
  // One that ends without reading is no mistake
  child.stdin.on('error', () => undefined).end(input);
  const { promise, resolve, reject } = Promise.withResolvers<number | null>();
  child.once('error', reject).once('close', resolve);
  const code = await promise;
  return { code, out: out.join('').trim(), error: error.join('').trim() };
}

export async function run(program: string, ...args: readonly string[]): Promise<string> {
  const { code, out, error } = await ran(program, args);
  const text = [out, error].filter((said) => said !== '').join('\n');
  if (code !== 0) throw new Error(`${program} failed (${String(code)}):\n${text}`);
  return text;
}

/** What macOS answers on a Mac with Intel: EBADARCH, which Node has no name for. */
const WRONG_MAC = -86;
/** Why the window did not open, in words for whoever makes the app. */
export const notOpened = (error: NodeJS.ErrnoException): Error =>
  error.errno === WRONG_MAC
    ? new Error('this app opens only on Macs with Apple silicon, and this one has Intel', {
        cause: error,
      })
    : error;

/** For what the system is not ready for at once. */
export async function again<T>(left: number, task: () => Promise<T>): Promise<T> {
  try {
    return await task();
  } catch (error) {
    if (left === 0) throw error;
    await pause(2000);
    return again(left - 1, task);
  }
}
