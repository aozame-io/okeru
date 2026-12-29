/** 比べるときの画面を作る。build.ts と time.ts が使う */
import { lstat, mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const OWN = import.meta.dir;
export const OUT = join(OWN, 'out');
export const page = join(OUT, 'page');
/** 画面がほとんど無いアプリ。窓そのものの大きさが分かる */
export const bare = join(OUT, 'bare');
export async function sizeOf(path: string): Promise<number> {
  const found = await lstat(path); // Mac の .app の中のリンクを、2 度数えない
  if (!found.isDirectory()) return found.size;
  const inside = await Promise.all((await readdir(path)).map((name) => sizeOf(join(path, name))));
  return inside.reduce((all, one) => all + one, 0);
}

export async function makePages(): Promise<void> {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(join(page, 'part'), { recursive: true });
  await Bun.build({ entrypoints: [join(OWN, 'page/index.html')], outdir: page, minify: true });
  await Promise.all(
    ['manifest.webmanifest', 'icon.png'].map((name) =>
      Bun.write(join(page, name), Bun.file(join(OWN, 'page', name))),
    ),
  );
  // よくあるアプリの部品: 4 KB ほどのコードを 200 個と、半分だけ縮む 8 MB（wasm や画像の代わり）
  await Promise.all(
    Array.from({ length: 200 }, (_, at) =>
      Bun.write(
        join(page, 'part', `${String(at)}.js`),
        Array.from(
          { length: 60 },
          (__, line) =>
            `export const value${String(at)}_${String(line)} = ${String((at * 7919 + line * 104_729) % 1_000_003)};`,
        ).join('\n'),
      ),
    ),
  );
  let seed = 1;
  const large = new Uint8Array(8 * 1024 * 1024).map((_, at) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return at % 128 < 64 ? seed & 255 : 0;
  });
  await Bun.write(join(page, 'large.bin'), large);

  await mkdir(bare);
  await Promise.all(
    ['manifest.webmanifest', 'icon.png'].map((name) =>
      Bun.write(join(bare, name), Bun.file(join(OWN, 'page', name))),
    ),
  );
  await Bun.write(join(bare, 'index.html'), '<!doctype html><title>Bench</title>');
}
