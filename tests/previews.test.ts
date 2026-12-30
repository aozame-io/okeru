import { expect, test } from 'bun:test';

import {
  changedIn,
  comment,
  fitting,
  type Id,
  newest,
  previewed,
  type Sha,
} from '../scripts/previews';

const SHA = 'a'.repeat(40);
const uploaded = (change: Record<string, unknown> = {}, run: Record<string, unknown> = {}) => ({
  id: 1,
  name: 'pr-preview-5',
  expired: false,
  created_at: '2026-12-30T00:00:00Z',
  workflow_run: {
    repository_id: 7,
    head_repository_id: 7,
    head_branch: 'feat/a',
    head_sha: SHA,
    ...run,
  },
  ...change,
});
const found = (...artifacts: unknown[]): unknown =>
  newest({ artifacts }, 'pr-preview-5', 'feat/a')?.id;

test('このリポジトリの、そのブランチの実行が上げたもののうち、一番新しいものを使う', () => {
  expect(
    found(uploaded(), uploaded({ id: 2, created_at: '2026-12-30T01:00:00Z' }), uploaded({ id: 3 })),
  ).toBe(2);
});

test('フォーク・ほかのブランチ・期限切れ・読めないものは使わない', () => {
  expect(
    found(
      uploaded({}, { head_repository_id: 8 }),
      uploaded({}, { repository_id: undefined, head_repository_id: undefined }),
      uploaded({}, { head_branch: 'feat/b' }),
      uploaded({}, { head_sha: '$(id)' }),
      uploaded({ expired: true }),
      uploaded({ id: '1/../2' }),
      uploaded({ name: 'pr-preview-55' }),
      uploaded({ workflow_run: null }),
      null,
    ),
  ).toBeUndefined();
  expect(() => newest({}, 'a', 'b')).toThrow('artifacts');
});

test('フォークと Dependabot の PR は載せず、新しいほうから並べる', () => {
  const pull = (number: number, login = 'a', from = 'o/r') => ({
    number,
    user: { login },
    head: { ref: `b${number}`, repo: { full_name: from } },
  });
  const open = [pull(1), pull(2, 'x', 'x/r'), pull(3, 'dependabot[bot]'), pull(4)];
  const deleted = { ...pull(5), head: { ref: 'b5', repo: null } };
  expect(previewed([...open, deleted], 'o/r').map(({ pr }) => Number(pr))).toEqual([4, 1]);
});

test('入りきらない 1 つは飛ばして、次を見る', () => {
  expect(fitting([{ bytes: 5 }, { bytes: 9 }, { bytes: 3 }], 10)).toEqual([
    { bytes: 5 },
    { bytes: 3 },
  ]);
});

test('コメントには、変わった見本のあるカタログだけへのリンクを書く', () => {
  const at = { pr: 5 as Id, sha: SHA as Sha };
  const changed = [
    { folder: '', count: changedIn({ new: ['a'], modified: ['b'], affected: [], docs: [] }) },
    { folder: 'react/', count: changedIn(undefined) },
    { folder: 'vue/', count: 1 },
  ];
  const text = comment({ ...at, changed, hasGuide: false });
  expect(text).toContain('（hono、2 個）](https://aozame-io.github.io/okeru/pr/5/catalog/?path=');
  expect(text).toContain(
    '（vue、1 個）](https://aozame-io.github.io/okeru/pr/5/catalog/vue/?path=',
  );
  expect(text).not.toContain('react');
  expect(text).not.toContain('/guide/');
  expect(comment({ ...at, changed: [], hasGuide: true })).toContain('変わった見本はありません');
  // 比べる相手が無い
  expect(comment({ ...at, changed: undefined, hasGuide: true })).not.toContain('見本');
});
