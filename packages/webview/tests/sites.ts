/**
 * The sites of others that open in a window of the app (`sites`), in a real window: `mise run test:sites`. What such a page finds, it sends
 * home, for nothing of the app speaks with it.
 */
import { join } from 'node:path';

import type { open as Open } from '../src/test';
import { browser } from './browser';
import { make } from './made';
import type { Own } from './outsideTasks';
import { functions, ORIGIN, site } from './stranger';

const isLinux = process.platform === 'linux';
const problems: unknown[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.error(`okeru-webview: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push({ what, is, wanted });
};
/** Waits for what comes by itself, for ten seconds at most. */
async function until(isThere: () => boolean | Promise<boolean>, turns = 100): Promise<boolean> {
  if (await isThere()) return true;
  if (turns === 0) return false;
  await Bun.sleep(100);
  return until(isThere, turns - 1);
}

using other = site();
using one = site(`<!doctype html><title>Alone</title><script type="module">
// Nobody is at the address of the app here, and Windows tries that for seconds before it gives up
const attempt = async (what) => {
  const began = performance.now();
  const late = new Promise((resolve) => setTimeout(resolve, 20_000, 'nothing'));
  try { return await Promise.race([what(), late]); } catch (error) { return error.name; }
  finally { took.push(Math.round(performance.now() - began)); }
};
const took = [];
const got = {
  functions: ${functions},
  opener: window.opener,
  file: await attempt(async () => (await fetch('${ORIGIN}/letters.txt')).text()),
  window: await attempt(async () => (await fetch('${ORIGIN}/~okeru/system', { method: 'POST', body: '' })).status),
  clipboard: await attempt(() => navigator.clipboard?.readText() ?? 'NotAllowedError'),
  place: await attempt(() => new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(() => resolve('given'), () => resolve('refused'));
  })),
  microphone: await attempt(async () => {
    if (!navigator.mediaDevices) return 'NotAllowedError';
    await navigator.mediaDevices.getUserMedia({ audio: true });
    return 'given';
  }),
  kept: await attempt(() => {
    localStorage.setItem('a', 'b');
    return localStorage.getItem('a');
  }),
  elsewhere: await attempt(async () => (await fetch('${other.address}/fetch')).text()),
  took,
};
await fetch('/told', { method: 'POST', body: JSON.stringify(got) });
location.href = '/second';
</script>`);
await using made = await make(
  ['clipboard', 'microphone=To hear', 'location=To find'],
  {},
  {},
  () => [`--site=${one.address}`],
);
const { visited, ...env } = await browser(made);
const { open } = (await import(join(made.folder, 'node_modules/@okeru/webview/dist/test.js'))) as {
  open: typeof Open;
};
await using app = await open({ app: made.app, env });
const page = await app.window();

const refused = await page.evaluate(async (address: string) => {
  const said = await fetch(address).catch((error: unknown) => (error as Error).name);
  globalThis.open(`${address}/alone`);
  return said;
}, one.address);
same('the page itself does not connect to the site', refused, 'TypeError');
const told = await Promise.race([one.told, Bun.sleep(90_000)]);
const { clipboard, microphone, took, ...rest } = (told ?? {}) as Record<string, unknown>;
console.error(Bun.inspect({ clipboard, microphone, took }));
same('the site has what a browser has, and nothing of the app', rest, {
  functions: [],
  opener: null,
  file: 'TypeError',
  window: 'TypeError',
  place: 'refused',
  kept: 'b',
  elsewhere: 'hello',
});
same('not even the clipboard', clipboard === 'NotAllowedError' || clipboard === 'TypeError', true);
same('and not the microphone', String(microphone).endsWith('Error'), true);
same('it goes on within itself', await until(() => one.asked.includes('second')), true);
await page.evaluate((address: string) => {
  location.href = `${address}/third`;
}, one.address);
same('a page that goes there opens it, too', await until(() => one.asked.includes('third')), true);
const state = await page.evaluate(async () => {
  const all = await (globalThis as unknown as Own).okeruWindow.appWindows();
  return [location.href, all.length];
});
same('the page stays, and knows of no other window', state, [`${ORIGIN}/`, 1]);
if (isLinux) {
  same('the browser has had nothing to do', await visited(), []);
  await page.evaluate((address: string) => void globalThis.open(`${address}/away`), other.address);
  await until(async () => {
    const all = await visited();
    return all.length > 0;
  });
  same('all other sites are for it', await visited(), [`${other.address}/away`]);
}

if (problems.length > 0) {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
