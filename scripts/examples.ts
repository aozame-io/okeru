/** examples のアプリを全部ビルドして、そのまま配れる 1 つのフォルダ（examples/.site）にまとめる: `mise run examples`。 */
import { cp, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const FROM = 'examples';
const SITE = join(FROM, '.site');
/** 置く場所。アドレスを先に決めないとビルドできないアプリ（Astro）だけが使う */
const base = process.env['BASE'] ?? '/okeru/demo/';

const entries = await readdir(FROM, { withFileTypes: true });
const found = await Promise.all(
  entries.map(async (entry) => {
    const about = Bun.file(join(FROM, entry.name, 'package.json'));
    if (!entry.isDirectory() || !(await about.exists())) return undefined;
    // `build` が無いのは、ブラウザで見せる物ではないアプリ（editor はデスクトップアプリ）
    const text = await about.text();
    return text.includes('"build":') ? entry.name : undefined;
  }),
);
const apps = found.filter((name) => name !== undefined);

// file: の okeru は毎回入れ直されるので、今ビルドしたものになる
await Bun.$`bun install --frozen-lockfile`.cwd(FROM);
await rm(SITE, { recursive: true, force: true });
await Promise.all(
  apps.map(async (name) => {
    const folder = join(FROM, name);
    await Bun.$`bun --bun run build`
      .cwd(folder)
      .env({ ...process.env, BASE: `${base}${name}/`, ASTRO_TELEMETRY_DISABLED: '1' })
      .quiet();
    await cp(join(folder, 'dist'), join(SITE, name), { recursive: true });
  }),
);
await cp(join(FROM, 'index.html'), join(SITE, 'index.html'));
console.warn(`examples: ${apps.join(', ')} are in ${SITE}`);
