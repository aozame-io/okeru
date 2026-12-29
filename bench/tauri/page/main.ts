/**
 * どちらの窓にも同じこの画面を出す。渡されたファイルに、測った時刻と速さを書く。
 * 窓とのやりとりだけが違う: Okeru は Web の標準（launchQueue とファイルの取っ手）、Tauri は invoke、Electron は ipcRenderer。
 */
type Bytes = Uint8Array<ArrayBuffer>;
type Port = {
  readonly name: string;
  read: () => Promise<Bytes>;
  write: (bytes: Bytes) => Promise<void>;
};
type Handle = {
  readonly name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<{
    write: (part: Bytes) => Promise<void>;
    close: () => Promise<void>;
  }>;
};
declare const launchQueue: {
  setConsumer: (consumer: (launch: { files: readonly Handle[] }) => void) => void;
};
type Tauri = { core: { invoke: <T>(name: string, body?: Bytes) => Promise<T> } };
/** electron/preload.cjs が渡すもの */
type Electron = {
  launched: () => Promise<string>;
  read: () => Promise<Bytes>;
  write: (bytes: Bytes) => Promise<void>;
};

const SCRIPT = Date.now();
const MB = 1024 * 1024;

function port(): Promise<Port> {
  const tauri = (globalThis as { __TAURI__?: Tauri }).__TAURI__;
  if (tauri !== undefined) {
    const { invoke } = tauri.core;
    return invoke<string>('launched').then((name) => ({
      name,
      read: async () => new Uint8Array(await invoke<ArrayBuffer>('read')),
      write: (bytes) => invoke('write', bytes),
    }));
  }
  const { bench } = globalThis as { bench?: Electron };
  if (bench !== undefined)
    return bench.launched().then((name) => ({
      name,
      read: async () => new Uint8Array(await bench.read()),
      write: bench.write,
    }));
  return new Promise((resolve) => {
    launchQueue.setConsumer(({ files: [handle] }) => {
      if (handle === undefined) return;
      resolve({
        name: handle.name,
        read: async () => new Uint8Array(await (await handle.getFile()).arrayBuffer()),
        write: async (bytes) => {
          const into = await handle.createWritable();
          await into.write(bytes);
          await into.close();
        },
      });
    });
  });
}
const frame = (): Promise<number> =>
  new Promise((resolve) => {
    requestAnimationFrame(resolve);
  });
/** 続けて何度かする。最初の1回は捨てる。1回あたりのミリ秒（真ん中の値） */
async function each(times: number, task: () => Promise<unknown>): Promise<number> {
  const took: number[] = [];
  // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ順に測る
  for (let at = 0; at <= times; at += 1) {
    const start = performance.now();
    await task();
    took.push(performance.now() - start);
  }
  const sorted = took.slice(1).toSorted((one, other) => one - other);
  return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
}
/** 速い時計が粗い WebView でも読めるように、まとめて測って割る */
async function many(times: number, task: () => Promise<unknown>): Promise<number> {
  const start = performance.now();
  // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ順に測る
  for (let at = 0; at < times; at += 1) await task();
  return (performance.now() - start) / times;
}
const load = async (path: string): Promise<number> => {
  const answer = await fetch(path, { cache: 'no-store' });
  if (!answer.ok) throw new Error(`${path}: ${String(answer.status)}`);
  return (await answer.arrayBuffer()).byteLength;
};

async function measured({ name, read, write }: Port, painted: number): Promise<object> {
  const start = { script: SCRIPT, painted };
  if (!name.startsWith('all')) return start;
  const paths = Array.from({ length: 200 }, (_, at) => `./part/${String(at)}.js`);
  const small = await each(10, () => Promise.all(paths.map(load)));
  const large = await each(10, async () => {
    if ((await load('./large.bin')) !== 8 * MB) throw new Error('large.bin is cut');
  });
  await write(new Uint8Array(1024).fill(7));
  await many(50, read);
  const ask = await many(500, read);
  const save = await many(100, () => write(new Uint8Array(1024).fill(7)));
  const much = new Uint8Array(64 * MB).fill(7);
  const writeMuch = await each(5, () => write(much));
  const readMuch = await each(5, async () => {
    const got = await read();
    if (got.length !== much.length || got.at(-1) !== 7) throw new Error('it is not the same');
  });
  return { ...start, small, large, ask, save, writeMuch, readMuch };
}

const given = await port();
await frame();
await frame();
const painted = Date.now();
const said = await measured(given, painted).catch((error: unknown) => ({ error: String(error) }));
await given.write(new TextEncoder().encode(JSON.stringify(said)));
