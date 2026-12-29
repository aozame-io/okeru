/* oxlint-disable no-namespace, no-non-null-assertion, no-await-expression-member, no-restricted-syntax, no-plusplus, no-await-in-loop, no-console -- 原因を調べる枝だけの使い捨てで、main には入れない */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type * as Made from '../src/index';
const { pack } = (await import(join(import.meta.dir, '../dist/index.js'))) as typeof Made;
const ROUNDS = Number(process.argv[2] ?? 30),
  LOAD = Number(process.argv[3] ?? 0),
  MODE = process.argv[4] ?? 'hide';
const folder = await mkdtemp(join(tmpdir(), 'kept-'));
const page = join(folder, 'page');
let round = 0;
let heard: (v: string) => void = () => {};
const server = Bun.serve({
  port: 0,
  async fetch(r) {
    heard(await r.text());
    return new Response(String(round), { headers: { 'access-control-allow-origin': '*' } });
  },
});
await Bun.write(
  join(page, 'index.html'),
  '<!doctype html><title>k</title><script src="a.js"></script>',
);
await Bun.write(join(page, 'manifest.webmanifest'), '{"name":"kept"}');
await Bun.write(
  join(page, 'a.js'),
  `
let r; const set=()=>localStorage.setItem('left', r);
if(${MODE === 'hide'}) addEventListener('pagehide', set);
fetch('${server.url.origin}', {method:'POST', body: String(localStorage.getItem('left'))}).then(a=>a.text()).then(t=>{ r=t; setTimeout(()=>{ if(${MODE !== 'hide'}) set(); close(); }, 150); });`,
);

const app = await pack({ page, outdir: join(folder, 'app'), id: 'io.example.kept' });
const program =
  process.platform === 'darwin'
    ? join(
        app,
        'Contents/MacOS',
        (await Array.fromAsync(new Bun.Glob('*').scan(join(app, 'Contents/MacOS'))))[0]!,
      )
    : app;
const env = {
  ...process.env,
  HOME: folder,
  XDG_DATA_HOME: join(folder, 'data'),
  XDG_CACHE_HOME: join(folder, 'cache'),
  XDG_CONFIG_HOME: join(folder, 'config'),
};
const load = Array.from({ length: LOAD }, () => Bun.spawn(['sh', '-c', 'while :; do :; done']));
let lost = 0;
const times: number[] = [];
for (round = 1; round <= ROUNDS; round++) {
  const p = Promise.withResolvers<string>();
  heard = p.resolve;
  const child = Bun.spawn([program], { env, stdout: 'ignore', stderr: 'ignore' });
  const v = await p.promise;
  const t = performance.now();
  await child.exited;
  times.push(performance.now() - t - 150);
  if (round > 1 && v !== String(round - 1)) {
    lost++;
  }
}
load.forEach((l) => l.kill());
if (MODE === 'hide') {
  // Opened again while it only waits for its end
  for (const wait of [200, 500, 900, 1300]) {
    const first = Promise.withResolvers<string>();
    heard = first.resolve;
    round++;
    await Bun.$`open ${app}`;
    await first.promise;
    await Bun.sleep(150 + wait);
    const again = Promise.withResolvers<string>();
    heard = again.resolve;
    round++;
    await Bun.$`open ${app}`.nothrow();
    const said = await Promise.race([again.promise, Bun.sleep(10_000).then(() => 'NOTHING')]);
    console.log(`opened again ${wait} ms after close(): ${said}, wanted ${round - 1}`);
    await Bun.sleep(3000);
  }
}
await server.stop(true);
times.sort((a, b) => a - b);
console.log(
  `${MODE} load ${LOAD}: lost ${lost} of ${ROUNDS - 1}; from close() to the end: ${times[ROUNDS >> 1]!.toFixed(0)} ms, at most ${times.at(-1)!.toFixed(0)}`,
);
await rm(folder, { recursive: true });
