/** 調べもの（main には入れない）: OS の画面で何が動くか */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { open as Open } from '../src/test';

const at = join(import.meta.dir, '../dist/test.js');
const { open } = (await import(at)) as { open: typeof Open };
const own = process.platform === 'win32' ? 'probe.exe' : 'probe';
const app = join('native', readdirSync('native').find((name) => name.endsWith('.app')) ?? own);
const variants: Record<string, Record<string, string>> = {
  plain: {},
  headers: { PROBE_ISOLATED: '1' },
  jsc: { JSC_useSharedArrayBuffer: '1' },
  xpc: { __XPC_JSC_useSharedArrayBuffer: '1' },
};
await Object.entries(variants).reduce(async (before, [name, env]) => {
  await before;
  const say = (text: string): void => console.warn(`PROBE ${process.platform} ${name} ${text}`);
  try {
    await using one = await open({ app, env: { ...env, MESA_SHADER_CACHE_DISABLE: 'true' } });
    const page = await one.window();
    await Bun.sleep(4000);
    say(await page.evaluate(() => document.title));
  } catch (error) {
    say(`FAILED ${String(error)}`);
  }
}, Promise.resolve());
