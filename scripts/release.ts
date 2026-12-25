/**
 * npm への公開（.github/workflows/release.yml が呼ぶ。手順は docs/RELEASE.md）。
 *
 *   check    … 出してよい状態かを見る。練習（STEP が stage でない）なら、止まる理由を並べるだけにする
 *   stage    … npm の承認待ちに置く。人が npm の画面で承認するまで、だれにも見えない
 *   release  … 承認されて npm に出た版の、タグと GitHub のリリースを作る
 */
import manifest from '../package.json';

const { GITHUB_REPOSITORY, GITHUB_SHA, GH_TOKEN, STEP } = process.env;
const { name, version } = manifest;
const prerelease = /-([a-z]+)/u.exec(version)?.[1];

/** npm に出ている版。承認待ちのものは見えないので、無いのと同じ */
async function published(
  which: string,
): Promise<{ version: string; gitHead?: string } | undefined> {
  const response = await fetch(`https://registry.npmjs.org/${name}/${which}`);
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`npm が ${String(response.status)} を返した`);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- npm の API が決めている形
  return (await response.json()) as { version: string; gitHead?: string };
}

async function github(path: string, body?: object): Promise<unknown> {
  const response = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY ?? ''}/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${GH_TOKEN ?? ''}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`GitHub: ${path} ${await response.text()}`);
  return response.json();
}

async function check(): Promise<void> {
  const reasons: string[] = [];
  if ('private' in manifest) reasons.push('package.json が private: true のまま');
  if ((await published(version)) !== undefined) {
    reasons.push(`${name}@${version} はもう npm にある。版を上げる`);
  }
  const runs = await github(
    `actions/workflows/ci.yml/runs?head_sha=${GITHUB_SHA ?? ''}&event=push&status=success&per_page=1`,
  );
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- GitHub の API が決めている形
  const { total_count: passed } = runs as { total_count: number };
  if (passed === 0) reasons.push('この commit の CI がまだ通っていない');

  for (const reason of reasons) console.warn(`::warning::公開できない理由: ${reason}`);
  if (reasons.length > 0 && STEP === 'stage') process.exitCode = 1;
}

async function stage(): Promise<void> {
  // 正式版がまだ無いうちは、プレリリースにも latest を付ける。付けないと、版を書かずに入れた人に中身の無い版が届く
  const latest = await published('latest');
  const tag = latest?.version.includes('-') === false ? (prerelease ?? 'latest') : 'latest';
  await Bun.$`npm stage publish --access public --tag ${tag}`;
}

async function release(): Promise<void> {
  const out = await published(version);
  if (out === undefined) throw new Error(`${name}@${version} がまだ npm に無い。先に承認する`);
  // main は承認を待つ間に進むので、固めたときの commit にタグを打つ
  if (out.gitHead === undefined)
    throw new Error('npm の版に、固めたときの commit が書かれていない');
  await github('releases', {
    tag_name: `v${version}`,
    target_commitish: out.gitHead,
    generate_release_notes: true,
    prerelease: prerelease !== undefined,
  });
}

const steps: Record<string, () => Promise<void>> = { check, stage, release };
const step = steps[process.argv[2] ?? ''];
if (step === undefined)
  throw new Error(`使い方: bun scripts/release.ts ${Object.keys(steps).join(' | ')}`);
await step();
