/**
 * PR ごとのプレビュー。GitHub の API の答えから、サイトに載せるものと、PR に書くコメントを決める。
 * 読み書きは scripts/pages.ts がする。それを動かすジョブは依存を入れないので、Valibot を使わず手で確かめる（docs/DATA.md）。
 */
import { type Brand, isText, tableOf } from '../packages/core/src/shape';
import { PREVIEWS_DIR, PUBLIC } from '../site/meta';

export type Id = number & Brand<'GitHubId'>;
export type Sha = string & Brand<'Sha'>;
export type Branch = string & Brand<'Branch'>;

const isId = (value: unknown): value is Id => Number.isSafeInteger(value) && Number(value) > 0;
const isSha = (value: unknown): value is Sha => isText(value) && /^[\da-f]{40,64}$/u.test(value);
const isBranch = (value: unknown): value is Branch =>
  isText(value) && value !== '' && value.length <= 1000;

const listOf = (value: unknown, what: string): unknown[] => {
  if (!Array.isArray(value)) throw new Error(`GitHub の答えの ${what} が読めない`);
  return value;
};

/** actions/upload-artifact で上げたもの */
export type Artifact = { id: Id; made: string; branch: Branch; sha: Sha };

/**
 * `name` の artifact のうち、一番新しいもの。フォークの PR も同じ名前で上げられるので、このリポジトリの `branch` の実行が
 * 上げたものだけを使う。
 */
export function newest(answer: unknown, name: string, branch: string): Artifact | undefined {
  return listOf(tableOf(answer)['artifacts'], 'artifacts')
    .flatMap((one): Artifact[] => {
      const { id, name: given, expired, created_at: made, workflow_run: run } = tableOf(one);
      const from = tableOf(run);
      const {
        head_branch: head,
        head_sha: sha,
        repository_id: here,
        head_repository_id: there,
      } = from;
      const isOurs = isId(here) && here === there;
      return given === name &&
        expired === false &&
        isOurs &&
        head === branch &&
        isBranch(head) &&
        isId(id) &&
        isSha(sha) &&
        isText(made)
        ? [{ id, made, branch: head, sha }]
        : [];
    })
    .toSorted((a, b) => b.made.localeCompare(a.made))[0];
}

export type PullRequest = { pr: Id; branch: Branch };

/** 1 つで 30〜60 MB。入りきらない分は `fitting` が外す */
const MOST = 20;

/**
 * プレビューを載せる PR。新しいほうから。フォークの PR と、上げたばかりの外のパッケージが入る Dependabot の PR は、
 * サイトと同じ場所で動かさない（preview.yml も作らない）。
 */
export const previewed = (answer: unknown, repository: string): PullRequest[] =>
  listOf(answer, 'PR')
    .flatMap((one): PullRequest[] => {
      const { number: pr, user, head } = tableOf(one);
      const { ref: branch, repo } = tableOf(head);
      const isOurs = tableOf(repo)['full_name'] === repository;
      const isBot = tableOf(user)['login'] === 'dependabot[bot]';
      return isOurs && !isBot && isId(pr) && isBranch(branch) ? [{ pr, branch }] : [];
    })
    .toSorted((a, b) => b.pr - a.pr)
    .slice(0, MOST);

/** サイト（main）を入れた artifact。pages.yml の build が上げる */
export const SITE_ARTIFACT = 'okeru-site';
/** その PR のプレビューの artifact。preview.yml が同じ名前で上げる */
export const artifactName = (pr: number): string => `pr-preview-${pr}`;

/** GitHub Pages に置けるのは全部で 1 GB まで。超えるとサイトごと出せないので、手前で止める */
export const PAGES_LIMIT = 900 * 1024 * 1024;

/** `room` バイトに収まる分。大きすぎる 1 つは飛ばして、次を見る */
export function fitting<Item extends { bytes: number }>(
  items: readonly Item[],
  room: number,
): Item[] {
  let left = room;
  return items.filter(({ bytes }) => {
    if (bytes > left) return false;
    left -= bytes;
    return true;
  });
}

/** 変わった見本の数。`folder` は、catalog/ から見たカタログの場所 */
export type Changed = { folder: string; count: number };

/** Soroe が書いた review.json にある、変わった見本とページの数 */
export function changedIn(review: unknown): number {
  const { new: added, modified, affected, docs } = tableOf(review);
  return [added, modified, affected, docs]
    .map((list) => (Array.isArray(list) ? list.length : 0))
    .reduce((sum, count) => sum + count, 0);
}

/** 自分のコメントを見分ける印。pages-deploy.yml の comment ジョブも、この印で探す */
export const MARK = '<!-- okeru-pr-preview -->';

export type Preview = {
  pr: Id;
  sha: Sha;
  /** 比べる相手が無ければ undefined */
  changed: readonly Changed[] | undefined;
  hasGuide: boolean;
};

/** PR に書くコメント。同じ commit なら同じ文になるので、書き直しが要るかもこれで分かる */
export function comment({ pr, sha, changed, hasGuide }: Preview): string {
  const url = `${PUBLIC}${PREVIEWS_DIR}/${pr}/`;
  const found = (changed ?? []).filter(({ count }) => count > 0);
  return [
    MARK,
    '### プレビュー',
    '',
    [
      `**[カタログ](${url}catalog/)**`,
      `[サンプルアプリ](${url}demo/)`,
      ...(hasGuide ? [`[ガイド](${url}guide/)`, `[ガイド（日本語）](${url}guide/ja/)`] : []),
    ].join(' ・ '),
    '',
    ...(changed === undefined
      ? []
      : found.length === 0
        ? ['- カタログに、変わった見本はありません。']
        : found.map(
            ({ folder, count }) =>
              `- [変わった見本を見くらべる（${folder === '' ? 'hono' : folder.replace('/', '')}、${count} 個）](${url}catalog/${folder}?path=/review/)`,
          )),
    ...(changed === undefined ? [] : ['']),
    `${sha} の時点。push すると数分で更新され、PR を閉じると、次にサイトを出すときに消えます。`,
  ].join('\n');
}
