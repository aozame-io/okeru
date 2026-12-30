/**
 * GitHub Pages に出すものをそろえる（.github/workflows/pages-deploy.yml）。main のサイトと、開いている PR のプレビューを
 * site/.pages に置き、PR に書くコメントを GITHUB_OUTPUT の `comments` に出す。
 *
 * Pages は 1 回のデプロイで全体が入れ替わる。サイトとプレビューのどちらが新しくなっても、もう片方は前に作ったもの
 * （artifact）を使って全部をそろえる。サイトが取れなければ落ちて、公開中のものが残る。**プレビューのせいでは落ちない。**
 * 取れた分だけを載せる。
 *
 * PR から来たものは、ファイルとして置くだけで動かさない。依存も使わない。
 */
import { appendFile, exists, mkdir, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { PREVIEWS_DIR } from '../site/meta';
import {
  type Artifact,
  artifactName,
  type Changed,
  changedIn,
  comment,
  fitting,
  newest,
  PAGES_LIMIT,
  type Preview,
  previewed,
  type PullRequest,
  SITE_ARTIFACT,
} from './previews';

const root = resolve(import.meta.dir, '..');
const out = join(root, 'site/.pages');
/** プレビューを広げておく所。大きさを見てから、入る分だけを out に移す */
const staged = `${out}-previews`;
const CATALOGS = ['', 'react/', 'preact/', 'vue/', 'svelte/'];

const {
  GITHUB_REPOSITORY: repository = 'aozame-io/okeru',
  GITHUB_OUTPUT: output,
  // サイトを作った実行の番号。プレビューだけを入れ替えるときは空で、前に作ったサイトを使う
  SITE_RUN: siteRun = '',
} = process.env;
const api = `repos/${repository}`;

const ask = (path: string): Promise<unknown> => Bun.$`gh api ${`${api}/${path}`}`.json();
const artifact = async (
  name: string,
  branch: string,
  from = 'actions',
): Promise<Artifact | undefined> =>
  newest(await ask(`${from}/artifacts?per_page=100&name=${name}`), name, branch);

/** artifact の中身を `dir` に広げる */
async function unpack(id: number, dir: string): Promise<void> {
  const zip = `${dir}.zip`;
  await mkdir(dir, { recursive: true });
  try {
    await Bun.$`gh api ${`${api}/actions/artifacts/${id}/zip`} > ${zip}`;
    await Bun.$`unzip -q ${zip} -d ${dir}`;
  } finally {
    await rm(zip, { force: true });
  }
}

/** フォルダの中身のバイト数 */
async function sizeOf(dir: string): Promise<number> {
  const listed = await Bun.$`du -sb ${dir}`.text();
  return Number(listed.split('\t')[0]);
}

/** 変わった見本。比べる相手の無いプレビューでは undefined */
async function changedOf(dir: string): Promise<Changed[] | undefined> {
  if (!(await exists(join(dir, 'before')))) return undefined;
  return Promise.all(
    CATALOGS.map(async (folder) => {
      const review: unknown = await Bun.file(join(dir, 'catalog', folder, 'review.json'))
        .json()
        .catch(() => undefined);
      return { folder, count: changedIn(review) };
    }),
  );
}

type Staged = Preview & { dir: string; bytes: number };

async function stage({ pr, branch }: PullRequest): Promise<Staged[]> {
  const dir = join(staged, String(pr));
  try {
    const found = await artifact(artifactName(pr), branch);
    if (found === undefined) return [];
    await unpack(found.id, dir);
    // Pages に上げるときにリンクの先が写されるので、この機械のファイルを指すリンクを混ぜられないようにする
    const links = await Bun.$`find ${dir} -type l`.text();
    if (links !== '') throw new Error('シンボリックリンクが入っている');
    if (!(await exists(join(dir, 'index.html')))) throw new Error('index.html が無い');
    const [bytes, changed, hasGuide] = await Promise.all([
      sizeOf(dir),
      changedOf(dir),
      exists(join(dir, 'guide/index.html')),
    ]);
    return [{ pr, sha: found.sha, changed, hasGuide, dir, bytes }];
  } catch (error) {
    console.warn(`::warning::PR ${pr} のプレビューを取れなかったので載せない: ${String(error)}`);
    return [];
  }
}

/** 載せたプレビューの、PR に書くコメント */
async function addPreviews(): Promise<{ pr: number; body: string }[]> {
  const open = previewed(await ask('pulls?state=open&per_page=100'), repository);
  const tried = await Promise.all(open.map(stage));
  const found = tried.flat();
  const taken = fitting(found, PAGES_LIMIT - (await sizeOf(out)));
  if (taken.length < found.length) {
    const left = found.filter((preview) => !taken.includes(preview)).map(({ pr }) => pr);
    console.warn(`::warning::Pages の上限に近いので載せない PR: ${left.join(', ')}`);
  }
  await mkdir(join(out, PREVIEWS_DIR), { recursive: true });
  return Promise.all(
    taken.map(async (preview) => {
      const { pr, sha, dir } = preview;
      await rename(dir, join(out, PREVIEWS_DIR, String(pr)));
      console.warn(`/${PREVIEWS_DIR}/${pr}/ ← ${sha}`);
      return { pr, body: comment(preview) };
    }),
  );
}

const site = await artifact(
  SITE_ARTIFACT,
  'main',
  siteRun === '' ? 'actions' : `actions/runs/${siteRun}`,
);
if (site === undefined)
  throw new Error(`main のサイト（${SITE_ARTIFACT}）が無い。Pages を main で動かす`);
await Promise.all([out, staged].map((dir) => rm(dir, { recursive: true, force: true })));
await unpack(site.id, out);

let comments: { pr: number; body: string }[] = [];
try {
  comments = await addPreviews();
} catch (error) {
  console.warn(`::warning::プレビュー抜きでサイトを出す: ${String(error)}`);
}
const line = `comments=${JSON.stringify(comments)}\n`;
if (output === undefined) console.warn(line);
else await appendFile(output, line);
