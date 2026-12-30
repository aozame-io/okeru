import { expect, test } from 'bun:test';

import { type Ask, approvedPull } from '../scripts/releaseApproval';

/** GitHub の返事の代わり。jq はそのまま通したことにする */
const answers =
  (pull: string, runs: string, approvals: Record<string, string>): Ask =>
  (path) => {
    if (path.startsWith('commits/')) return Promise.resolve(pull);
    if (path.startsWith('actions/runs?')) return Promise.resolve(runs);
    return Promise.resolve(approvals[path.split('/')[2] ?? ''] ?? '');
  };

test('最後の commit で承認された PR の番号を返す', async () => {
  const ask = answers('94 abc', '1\n2', { '2': 'approved' });
  expect(await approvedPull('sha', ask)).toBe('94');
});

test('承認の記録が無ければ、返さない', async () => {
  expect(await approvedPull('sha', answers('94 abc', '1\n2', {}))).toBeUndefined();
  expect(await approvedPull('sha', answers('94 abc', '', {}))).toBeUndefined();
});

test('却下は、承認と数えない', async () => {
  expect(await approvedPull('sha', answers('94 abc', '1', { '1': 'rejected' }))).toBeUndefined();
});

test('その commit になった PR が無ければ、返さない', async () => {
  expect(await approvedPull('sha', answers('', '1', { '1': 'approved' }))).toBeUndefined();
});
