/**
 * Opens a small app in a real window. It has to read and write the file it was given, and nothing else: `mise run test:window`.
 * A screen is needed; without one, run it under `xvfb-run`. It says how fast that was, too.
 */
import { join } from 'node:path';

import { ends, found, make } from './made';

/** Opened together: each window has one of them, and knows nothing of the other. */
const NAMES = ['メモ.txt', 'other.txt'];
const FIRST = 'first';
/** Of the last window, as it was kept. The next one has it again. */
const SIZE = [640, 480];
/**
 * In milliseconds. In the CI, Linux and the Macs with Apple silicon are steady (64 MB written in 0.4 to 1.9 seconds), so a window that
 * has become slow is seen there. Windows (1.4 to 13.6) and the Macs with Intel (1.5 to 27.7) are not, and there it only has to go on.
 */
const isSteady =
  process.platform === 'linux' || (process.platform === 'darwin' && process.arch === 'arm64');
const LIMITS = isSteady
  ? { start: 20_000, write: 6000, read: 6000 }
  : { start: 40_000, write: 60_000, read: 40_000 };
const expectedIn = (name: string): object => ({
  name,
  text: FIRST,
  isDated: true,
  again: 'written over',
  isSame: true,
  withoutWord: 403,
  wrongWord: 403,
  outside: 404,
  frame: { said: 'refused', given: false },
  hasWorker: false,
  inside: 'aBCd',
  parts: [
    [206, 'bytes 2-4/26', 'cde'],
    [206, 'bytes 24-25/26', 'yz'],
    [416, 'bytes */26', ''],
  ],
  size: SIZE,
});
type Found = { times: { write: number; read: number; began: number } };
const isFound = (said: object): said is Found => 'times' in said;

await using made = await make();
const { folder, kept, open, program } = made;
const paths = NAMES.map((name) => join(folder, name));
// After the build, which may take longer than what the page takes for "just now"
await Promise.all(paths.map((path) => Bun.write(path, FIRST)));
const [width, height] = SIZE;
await Bun.write(
  join(kept, 'window.json'),
  JSON.stringify({ width, height, at: null, maximized: false }),
);

const problems: unknown[] = [];
const start = Date.now();
const window = open(...paths);
const said = await Promise.all(paths.map((path) => found(path, isFound)));
const times = said.map((one) => one.times);
const expected = NAMES.map((name) => expectedIn(name));
// A second window lies beside the first one, and has its size
if (
  !Bun.deepEquals(
    said,
    expected.map((one, at) => ({ ...one, times: times[at] })),
  )
)
  problems.push({ expected, said });

const slowest = {
  start: Math.max(...times.map((one) => one.began - start)),
  write: Math.max(...times.map((one) => one.write)),
  read: Math.max(...times.map((one) => one.read)),
};
console.error(
  `okeru-webview: two windows after ${slowest.start.toFixed(0)} ms; 64 MB written in ${slowest.write.toFixed(0)} ms and read in ${slowest.read.toFixed(0)} ms; the program has ${String(Bun.file(program).size)} bytes`,
);
if (slowest.start > LIMITS.start || slowest.write > LIMITS.write || slowest.read > LIMITS.read)
  problems.push({ slowest, LIMITS });

// The app is opened once more while it is open
const later = join(folder, 'later.txt');
await Bun.write(later, FIRST);
const second = open(later);
// The first one takes the file. A Mac sees to that itself, but not when the program is opened without it, as here
if (process.platform !== 'darwin' && !(await ends(second)))
  problems.push('the second one did not hand its file over');
await found(later, isFound);

await Promise.all([...paths, later].map((path) => Bun.write(path, 'close')));
const ended = await Promise.all([window, second].map(ends));
if (!ended.every(Boolean)) problems.push('the app did not end after its windows had closed');
const placed: unknown = await Bun.file(join(kept, 'window.json')).json();
if (typeof placed !== 'object' || placed === null || !('width' in placed) || placed.width !== width)
  problems.push({ placed });

if (problems.length === 0) console.error('okeru-webview: the window does what it should');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
