/** 試すための枝だけに置く */
import { createReadStream } from 'node:fs';
import { mkdtemp, open, rename, rm, writeFile } from 'node:fs/promises';
import { createServer, get } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = await mkdtemp(join(tmpdir(), 'probe-'));
const path = join(folder, 'a.wasm');
const say = async (what: string, work: Promise<unknown>): Promise<void> => {
  console.error(what, await work.then(() => 'ok').catch(String));
};
const fresh = async (): Promise<void> => {
  await writeFile(`${path}.new`, new Uint8Array(3_000_000));
};
await writeFile(path, new Uint8Array(3_000_000));
const handle = await open(path);
await fresh();
await say('open: replace', rename(`${path}.new`, path));
await say('open: away', rename(path, `${path}.1`));
await fresh();
await say('open: then new', rename(`${path}.new`, path));
await say('open: rm old', rm(`${path}.1`));
await handle.close();
const server = createServer((_, response) => {
  createReadStream(path).pipe(response);
});
server.listen(0);
await Bun.sleep(100);
const { port } = server.address() as AddressInfo;
const left = Array.from({ length: 10 }, async () => {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  const asked = get(`http://127.0.0.1:${String(port)}/`, (response) => {
    response.once('data', () => {
      asked.destroy();
      resolve(true);
    });
  });
  asked.on('error', () => undefined);
  await promise;
});
await Promise.all(left);
await Bun.sleep(3000);
await fresh();
await say('left: replace', rename(`${path}.new`, path));
await say('left: away', rename(path, `${path}.2`));
await fresh();
await say('left: then new', rename(`${path}.new`, path));
await say('left: rm old', rm(`${path}.2`));
// oxlint-disable-next-line unicorn/no-process-exit -- 試すための枝だけ
process.exit(0);
