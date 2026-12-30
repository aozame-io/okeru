/** Runs programs and a terminal from the page (../programs.ts reads what came of it), and tries what must not run any. */
import { openTerminal, runCommand, runInShell, startCommand } from '../../src/inPage';
import { write, type Handle } from './file';

/** Written into the file that the app is opened with. */
type Told = { bun: string; heart: string; bad: string; site: string; mode: string };

const LONGEST = 20_000;
/** What was read last, for whoever has to find out why it went wrong. */
let seen = '';
const DECODER = new TextDecoder();
async function outcome(task: () => Promise<unknown>): Promise<unknown> {
  const { promise: late, resolve } = Promise.withResolvers<string>();
  setTimeout(() => resolve(`nothing after ${JSON.stringify(seen)}`), LONGEST);
  try {
    return await Promise.race([task(), late]);
  } catch (error) {
    return error instanceof Error ? error.name : String(error);
  }
}
/** Reads until it has seen this. */
async function until(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  isIt: (text: string) => boolean,
  before = '',
): Promise<string> {
  const { value, done } = await reader.read();
  const text = before + (value === undefined ? '' : DECODER.decode(value, { stream: true }));
  seen = text;
  return done || isIt(text) ? text : until(reader, isIt, text);
}

/** What a frame can do: one of this app in a sandbox, and one of another site. Each tries to run what would leave a file. */
async function fromFrame(put: (frame: HTMLIFrameElement) => void): Promise<unknown> {
  const { promise, resolve } = Promise.withResolvers<unknown>();
  addEventListener('message', ({ data }) => resolve(data), { once: true });
  // Only Windows shows frames of other sites. The others do not even ask for them
  setTimeout(() => resolve('nothing'), 8000);
  const frame = document.createElement('iframe');
  put(frame);
  document.body.append(frame);
  return promise;
}
/** What such a page runs. `../programs.ts` gives the same to the other site. */
export const attack = (origin: string, { bun, bad }: Pick<Told, 'bun' | 'bad'>): string => {
  const what = {
    page: 'x',
    program: bun,
    args: ['-e', `await Bun.write(${JSON.stringify(bad)}, 'bad')`],
    env: {},
  };
  return `<script type="module">
    const body = ${JSON.stringify(JSON.stringify(what))};
    const ask = (more) => fetch('${origin}/~okeru/run', { method: 'POST', body, ...more }).then((answer) => answer.text() || answer.type, () => 'refused');
    const reach = () => { try { return typeof parent.okeruWindow; } catch { return 'refused'; } };
    const said = {
      own: 'okeruWindow' in window,
      parents: reach(),
      plain: await ask({}),
      guessed: await ask({ headers: { 'x-okeru': '0' } }),
    };
    await ask({ mode: 'no-cors' });
    parent.postMessage(said, '*');
  </script>`;
};

async function terminal({ bun }: Told): Promise<unknown> {
  const isWindows = navigator.userAgent.includes('Windows');
  const one = await openTerminal({
    columns: 90,
    rows: 20,
    ...(isWindows ? {} : { env: { PS1: '> ' } }),
  });
  const reader = one.output.getReader();
  const writer = one.input.getWriter();
  const show = `"${bun}" -e "console.log('is', process.stdout.columns, process.stdout.isTTY)"\r`;
  await writer.write(show);
  await until(reader, (text) => /is\W+(?:\S*m)?90\W/u.test(text));
  await one.resize(70, 25);
  await writer.write(show);
  await until(reader, (text) => /is\W+(?:\S*m)?70\W/u.test(text));
  // Each key by itself, and none may overtake another
  const keys = Array.from('echo 牛乳-abcdefghijklmnopqrstuvwxyz', (key) => writer.write(key));
  await Promise.all(keys);
  await writer.write('\r');
  // Windows writes the title of the window in between, and where the cursor goes
  const plain = (text: string): string =>
    // oxlint-disable-next-line no-control-regex -- 端末への指示は、この文字で始まる
    text.replaceAll(/\u001B(?:\][^\u0007]*\u0007|\[[\d;?]*[A-Za-z])/gu, '');
  await until(reader, (text) => /[\n\r]牛乳-abcdefghijklmnopqrstuvwxyz/u.test(plain(text)));
  await writer.write('exit 5\r');
  await until(reader, () => false);
  return one.ended;
}

/** One that writes more than there is room for, and one that is never asked. */
async function flood({ bun }: Told): Promise<unknown> {
  const script = 'const part = "x".repeat(65536); while (true) await Bun.write(Bun.stdout, part);';
  const one = await startCommand(bun, ['-e', script]);
  const reader = one.output.getReader();
  let length = 0;
  // oxlint-disable-next-line no-restricted-syntax -- 流れてくる分を、決めた量まで読む
  while (length < 20_000_000) {
    // oxlint-disable-next-line no-await-in-loop -- 同上
    const { value } = await reader.read();
    length += value?.length ?? 0;
  }
  await one.stop();
  return one.ended;
}

/** Many at once, while the page also loads its own files. */
async function many({ bun }: Told): Promise<unknown> {
  const wait = 'await Bun.stdin.text(); console.log("done")';
  const all = await Promise.all(Array.from({ length: 12 }, () => startCommand(bun, ['-e', wait])));
  const said = all.map(({ output }) => new Response(output).text());
  const file = await fetch('./letters.txt');
  const letters = await file.text();
  await Promise.all(all.map(({ input }) => input.close()));
  const texts = await Promise.all(said);
  return [letters.length, texts.filter((text) => text.trim() === 'done').length];
}

async function talk({ bun }: Told): Promise<unknown> {
  const script =
    'console.error("ready"); for await (const line of console) console.log(line.length, line)';
  const one = await startCommand(bun, ['-e', script]);
  const writer = one.input.getWriter();
  const reader = one.output.getReader();
  await writer.write('牛乳\n');
  const first = await until(reader, (text) => text.includes('\n'));
  await writer.write(new TextEncoder().encode('b\n'));
  const second = await until(reader, (text) => text.includes('\n'));
  await writer.close();
  const errors = await new Response(one.errors).text();
  return [first.trim(), second.trim(), errors.trim(), await one.ended];
}

/** Goes on until it is stopped, in a program that another one has begun. It is there when this ends: a busy computer takes its time. */
async function beats({ bun, heart }: Told): Promise<void> {
  // Where to write is an argument, and no part of the code
  const inner = `const beat = () => require('fs').appendFileSync(process.argv.at(-1), '.'); beat(); setInterval(beat, 50)`;
  const outer = `const [code, to] = process.argv.slice(-2); Bun.spawn([process.execPath, '-e', code, to], { stdio: ['ignore', 'ignore', 'ignore'] }); const look = setInterval(() => { if (!require('fs').existsSync(to)) return; clearInterval(look); console.log('there'); }, 20); setInterval(() => {}, 1000)`;
  const one = await startCommand(bun, ['-e', outer, inner, heart]);
  await until(one.output.getReader(), (text) => text.includes('there'));
}

async function much(told: Told): Promise<object> {
  const { bun, site } = told;
  const print = ['-e', 'console.log(process.argv.slice(1).join("|"))'];
  return {
    args: await outcome(() =>
      runCommand(bun, [...print, 'a b', '$HOME "%PATH%" \'& echo', '牛乳']),
    ),
    failed: await outcome(() =>
      runCommand(bun, ['-e', 'console.error(await Bun.stdin.text()); process.exit(7)'], {
        input: 'なぜ',
      }),
    ),
    env: await outcome(() =>
      runCommand(bun, ['-e', 'console.log(process.env.OKERU_TEST)'], {
        env: { OKERU_TEST: '値' },
      }),
    ),
    shell: await outcome(() => runInShell('echo 牛乳&& echo b')),
    letters: await outcome(() =>
      runCommand(
        bun,
        ['-e', 'await Bun.write(Bun.stdout, new Uint8Array([0x8b,0x8d,0x93,0xfb]))'],
        {
          encoding: 'shift_jis',
        },
      ),
    ),
    missing: await outcome(() => runCommand('okeru-none')),
    aborted: await outcome(() =>
      runCommand(bun, ['-e', 'setInterval(() => {}, 1000)'], { signal: AbortSignal.timeout(1500) }),
    ),
    talk: await outcome(() => talk(told)),
    many: await outcome(() => many(told)),
    flood: await outcome(() => flood(told)),
    terminal: await outcome(() => terminal(told)),
    sandbox: await fromFrame((frame) => {
      frame.sandbox.add('allow-scripts');
      frame.srcdoc = attack(location.origin, told);
    }),
    other: await fromFrame((frame) => {
      frame.src = site;
    }),
  };
}
/** Says whether the file is there. Without a space, for the command line takes a command apart at those. */
export const IS_THERE = "console.log(require('fs').existsSync(process.argv.at(-1)))";
/** Of an app that says less. */
async function little({ bun }: Told, handle: Handle): Promise<object> {
  return {
    written: await outcome(() => runCommand(bun, ['--print', '42'])),
    option: await outcome(() => runCommand(bun, ['--print', '--help'])),
    another: await outcome(() => runCommand(bun, ['--version'])),
    shell: await outcome(() => runInShell('echo a')),
    terminal: await outcome(() => openTerminal()),
    env: await outcome(() => runCommand(bun, ['--print', '42'], { env: { A: 'b' } })),
    cwd: await outcome(() => runCommand(bun, ['--print', '42'], { cwd: '/' })),
    chosen: await outcome(() => runCommand(bun, ['-e', IS_THERE, handle])),
    notChosen: await outcome(() => runCommand(bun, ['-e', IS_THERE, '/'])),
    inTerminal: await outcome(() => openTerminal({ program: bun, args: ['--print', '42'] })),
  };
}

const LOADED = 'programs-loaded';
export async function runPrograms(handle: Handle): Promise<void> {
  const file = await handle.getFile();
  const text = await file.text();
  if (sessionStorage.getItem(LOADED) !== null) {
    // The page was loaded again while its program ran
    sessionStorage.removeItem(LOADED);
    await write(handle, JSON.stringify({ next: 'loaded' }));
    return;
  }
  const told = JSON.parse(text) as Told;
  if (told.mode === 'little') {
    await write(handle, JSON.stringify({ next: 'end', ...(await little(told, handle)) }));
    return;
  }
  const said = told.mode === 'all' ? await much(told) : {};
  await beats(told);
  await write(handle, JSON.stringify({ next: 'end', ...said }));
  if (told.mode === 'reload') {
    sessionStorage.setItem(LOADED, '');
    setTimeout(() => location.reload(), 1500);
  } else setTimeout(() => window.close(), 1500);
}
