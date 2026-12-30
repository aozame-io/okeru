/**
 * 正式版を npm に出す前に、その版を main に入れた PR を人が承認したかを、GitHub の記録で確かめる（scripts/release.ts の approved）。
 * マージの前にも release-gate.yml が止めるが、GitHub の設定が外れると止まらない。出した版は取り消せないので、出す側でも見る。
 */

/** 正式版の PR の承認を待つ環境（release-gate.yml の approval） */
const ENVIRONMENT = 'release-approval';

/** GitHub の API に聞いて、jq の結果を文字で返す */
export type Ask = (path: string, jq: string) => Promise<string>;

/** `sha` になった PR が、最後の commit で承認されていれば、その番号。無ければ undefined */
export async function approvedPull(sha: string, ask: Ask): Promise<string | undefined> {
  const pull = await ask(
    `commits/${sha}/pulls`,
    `[.[] | select(.merged_at != null and .merge_commit_sha == "${sha}")][0] | select(.) | "\\(.number) \\(.head.sha)"`,
  );
  const [number = '', head = ''] = pull.split(' ');
  if (number === '' || head === '') return undefined;
  const runs = await ask(
    `actions/runs?head_sha=${head}&event=pull_request&per_page=100`,
    '.workflow_runs[].id',
  );
  const states = await Promise.all(
    runs
      .split('\n')
      .filter((run) => run !== '')
      .map((run) =>
        ask(
          `actions/runs/${run}/approvals`,
          `.[] | select(any(.environments[]; .name == "${ENVIRONMENT}")) | .state`,
        ),
      ),
  );
  return states.flatMap((said) => said.split('\n')).includes('approved') ? number : undefined;
}

/** 正式版なら、GITHUB_SHA になった PR が承認されているかを見る（gh が要る）。されていなければ、理由を渡して `fail` を呼ぶ */
export async function requireApproval(
  version: string,
  fail: (why: string) => never,
): Promise<void> {
  if (version.includes('-')) {
    console.log(`${version} はプレリリースなので、承認は要らない`);
    return;
  }
  const { GITHUB_SHA: sha = '', GITHUB_REPOSITORY: repo = '' } = process.env;
  if (sha === '' || repo === '') fail('GITHUB_SHA と GITHUB_REPOSITORY が要る');
  const pull = await approvedPull(sha, async (path, jq) => {
    const said = await Bun.$`gh api ${`repos/${repo}/${path}`} --jq ${jq}`.text();
    return said.trim();
  });
  if (pull === undefined)
    fail(
      `${version} は正式版なのに、${sha} を main に入れた PR に「リリースの承認」の記録が無い。何も出していない（docs/RELEASE.md の「うまくいかないとき」）`,
    );
  console.log(`${version} は PR #${pull} で承認されている`);
}
