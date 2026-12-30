/** カタログの見本を全部 Chrome で描いて、操作（play）と読み上げやすさ（axe）を確かめる: `mise run test:catalog`。型も見る。 */
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

const FROM = 'examples/catalog';

await Bun.$`bun install --frozen-lockfile`.cwd('examples').quiet();
const found = await Array.fromAsync(new Bun.Glob('*/soroe.config.ts').scan({ cwd: FROM }));
if (found.length === 0)
  throw new Error(`${FROM} にカタログが無い（${String(await readdir(FROM))}）`);
const names = found.map((file) => file.split('/')[0] ?? '');
const results = await Promise.all(
  names.map(async (name) => {
    const cwd = join(FROM, name);
    const types = await Bun.$`bun check --no-script -p .`.cwd(cwd).nothrow().quiet();
    const stories = await Bun.$`bunx --bun soroe test`.cwd(cwd).nothrow().quiet();
    console.warn(`== ${name}\n${types.text()}${stories.text()}${stories.stderr.toString()}`);
    return types.exitCode === 0 && stories.exitCode === 0;
  }),
);
if (results.includes(false)) process.exit(1);
