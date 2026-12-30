/**
 * PR のプレビューを作る（`mise run site:pr`）。
 *
 *   bun scripts/prPreview.ts [比べる相手のブランチ。無ければ origin/main]
 *
 * 出力は site/.preview。
 *   catalog/  いまのブランチのカタログ。?path=/review/ に、変わった見本の一覧が出る
 *   before/   分かれる前のカタログ。見くらべる相手
 *   demo/     サンプルアプリ
 *   guide/    ガイド。1 つで 28 MB あるので、ガイドを変えた PR だけ
 * PR では .github/workflows/preview.yml がこれを作り、pages-deploy.yml が <サイト>/pr/<番号>/ に出す。
 */
import { cp, exists, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { DEMO_DIR, PREVIEWS_DIR, PUBLIC } from '../site/meta';
import { withTree } from './worktree';

process.chdir(resolve(import.meta.dir, '..'));

const out = 'site/.preview';
const GUIDE = ['docs/index.md', 'docs/pwa', 'docs/webview', 'docs/ja', 'docs/images', 'site'];

const [target = 'origin/main'] = process.argv.slice(2);
const { PREVIEW_PR: pr = '0' } = process.env;
const here = new URL(`${PREVIEWS_DIR}/${pr}/`, PUBLIC);
// GitHub が PR と main を合わせた commit では、合わせた main そのものになる
const merged = await Bun.$`git merge-base ${target} HEAD`.text();
const base = merged.trim();

await rm(out, { recursive: true, force: true });

// カタログを足す前の commit から分かれた PR には、比べる相手が無い
const looked = await Bun.$`git cat-file -e ${`${base}:scripts/catalog.ts`}`.nothrow().quiet();
const hasBefore = looked.exitCode === 0;
await Bun.$`bun scripts/catalog.ts ${join(out, 'catalog')} ${hasBefore ? ['../before', target] : []}`;
if (hasBefore) {
  await withTree(base, async ({ dir, env }) => {
    // カタログが読む @okeru/pwa の型
    await Bun.$`bun packages/pwa/pack.ts`.cwd(dir).env(env).quiet();
    await Bun.$`bun scripts/catalog.ts ${resolve(out, 'before')}`.cwd(dir).env(env);
  });
}

await Bun.$`bun scripts/examples.ts`.env({
  ...process.env,
  BASE: `${here.pathname}${DEMO_DIR}/`,
});
await cp('examples/.site', join(out, DEMO_DIR), { recursive: true });

const guide = await Bun.$`git diff --name-only ${base} HEAD -- ${GUIDE}`.text();
if (guide !== '') {
  // サンプルアプリとカタログは隣にあるので、ガイドには入れない
  await Bun.$`bun -e ${`import { buildSite } from './site/build'; await buildSite('${out}/guide');`}`.env(
    {
      ...process.env,
      SITE: new URL('guide/', here).href,
    },
  );
}

// 短いアドレス（<サイト>/pr/<番号>/）でも開けるように
await Bun.write(
  join(out, 'index.html'),
  '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>okeru</title><meta http-equiv="refresh" content="0; url=catalog/"><a href="catalog/">カタログ</a>\n',
);
const has = async (name: string): Promise<string> =>
  (await exists(join(out, name))) ? 'あり' : '無し';
console.warn(`${out}: 比べる相手 ${await has('before')}、ガイド ${await has('guide')}`);
