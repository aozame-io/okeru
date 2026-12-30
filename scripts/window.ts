/**
 * 前に公開した窓（packages/webview の Rust の部分）を使い回せるかを決めて、取ってくる。
 * .github/workflows の ci.yml・release.yml・release-window.yml・window.yml が使う。依存のパッケージは使わない（release.yml は bun だけを入れる）。
 *
 *   bun scripts/window.ts compare [commit]
 *                                      一番近い版のタグと比べる（GITHUB_OUTPUT に次の 2 つ）
 *                                      base:   窓の組み立てに使う物が同じなら、その版のタグ。違えば空
 *                                      tested: 窓の試験に関わる物が全部同じで、その版で試してあれば true。
 *                                              PR では、取り込む先の main（commit）と全部同じときも true
 *   bun scripts/window.ts prepared     この commit になった PR の枝で、同じ窓を全部の OS で試してあれば、その実行の番号
 *                                      （GITHUB_OUTPUT に prepared。無ければ空。試している途中なら待つ）
 *   bun scripts/window.ts fetch <タグ> その版の 4 つの窓を npm から取り、このリポジトリの Release が作った物だと確かめて bin/ に置く
 */
import { appendFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';

import { sameMise } from './mise';

process.chdir(resolve(import.meta.dir, '..'));

const REPO = 'aozame-io/okeru';
const PACKAGE = 'packages/webview';
const NAME = '@okeru/webview';
/** 窓の組み立てに使う物。機械や手順が変わっても作り直すように、window.yml も入れる */
const BUILD = [
  `${PACKAGE}/host`,
  `${PACKAGE}/host.ts`,
  'rust-toolchain.toml',
  '.github/workflows/window.yml',
];
/** 版を上げる PR の枝で、窓を先に試すワークフロー */
const TRIED = 'release-window.yml';
/** 窓の試験に関わらない物。tests は、CI の「検査と試験」がいつも動かす。package.json は下で、版を除いて比べる */
const APART = ['README.md', 'package.json', 'tests'].map((path) => `:(exclude)${PACKAGE}/${path}`);

/** ビルドが書き出す（git に無い）ファイルは、元のファイルを見る。ここを動かすジョブは、依存を入れず、ビルドもしない */
const WRITTEN: Partial<Record<string, string[]>> = {
  'packages/pwa/src/build/workerSource': [
    'worker/worker',
    'worker/less',
    'worker/dev',
    'worker/beside',
    'page/relayed',
  ].map((name) => resolve(`packages/pwa/src/${name}`)),
};

/** packages/webview は、npm に出すときに packages/core や packages/pwa の一部を取り込む。そのファイルを import から探す */
async function outside(files: string[], seen = new Set<string>()): Promise<string[]> {
  const fresh = files.filter((file) => !seen.has(file));
  if (fresh.length === 0) return [...seen].filter((file) => !file.startsWith(`${PACKAGE}/`));
  fresh.forEach((file) => {
    seen.add(file);
  });
  const reader = new Bun.Transpiler({ loader: 'ts' });
  const next = await Promise.all(
    fresh.map(async (file) => {
      const text = await Bun.file(file).text();
      const imports = reader.scanImports(text.replace(/^#!.*/u, ''));
      const own = imports
        .filter(({ path }) => path.startsWith('.'))
        .flatMap(({ path }) => WRITTEN[relative('.', resolve(dirname(file), path))] ?? [path]);
      return Promise.all(own.map((path) => Bun.resolve(path, resolve(dirname(file)))));
    }),
  );
  const found = next.flat().filter((path) => path.endsWith('.ts'));
  return outside(
    found.map((path) => relative('.', path)),
    seen,
  );
}

async function isSame(tag: string, paths: string[]): Promise<boolean> {
  const { exitCode, stderr } = await Bun.$`git diff --quiet ${tag} HEAD -- ${paths}`
    .quiet()
    .nothrow();
  if (exitCode > 1) throw new Error(stderr.toString());
  return exitCode === 0;
}

type Manifest = { version: string };
async function manifestAt(commit: string, path: string): Promise<Manifest> {
  const text = await Bun.$`git show ${`${commit}:${path}`}`.text();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 自分の package.json
  return JSON.parse(text) as Manifest;
}

/** 版のほかは同じか */
async function isSameManifest(tag: string, path: string): Promise<boolean> {
  const there = await Bun.$`git cat-file -e ${`${tag}:${path}`}`.quiet().nothrow();
  if (there.exitCode !== 0) return false;
  const [before, now] = await Promise.all([manifestAt(tag, path), manifestAt('HEAD', path)]);
  return Bun.deepEquals({ ...before, version: '' }, { ...now, version: '' });
}

/** 窓の試験に関わる物が、その commit と全部同じか */
async function isSameTried(commit: string): Promise<boolean> {
  const listed = await Bun.$`git ls-files ${`${PACKAGE}/*.ts`}`.text();
  const own = listed
    .split(/\s+/u)
    .filter((path) => path !== '' && !path.startsWith(`${PACKAGE}/tests/`));
  const same = await Promise.all([
    isSame(commit, [PACKAGE, 'tsconfig.json', ...(await outside(own)), ...APART]),
    // 根元には、組み立てに使う Bun の版が、packages/core と config には、取り込む部品（Valibot など）の版がある
    ...[
      'package.json',
      'packages/core/package.json',
      'packages/config/package.json',
      `${PACKAGE}/package.json`,
    ].map((path) => isSameManifest(commit, path)),
  ]);
  return same.every(Boolean);
}

async function isTested(tag: string): Promise<boolean> {
  const { version } = await manifestAt('HEAD', 'package.json');
  // alpha では Mac で動かしていない（release.yml）。beta からは、ここで初めて Mac でも試す
  if (tag.includes('-alpha.') && !version.includes('-alpha.')) return false;
  return isSameTried(tag);
}

async function output(name: string, value: string): Promise<void> {
  const file = process.env['GITHUB_OUTPUT'];
  if (file !== undefined) await appendFile(file, `${name}=${value}\n`);
  console.log(`${name}=${value}`);
}

/** 組み立てから試験まで、窓に関わる物が、その commit と全部同じか */
async function isUntouched(commit: string): Promise<boolean> {
  const [before, now, ...same] = await Promise.all([
    Bun.$`git show ${`${commit}:mise.toml`}`.text(),
    Bun.file('mise.toml').text(),
    isSame(commit, [...BUILD, 'bun.lock', 'bunfig.toml', 'scripts/apt.ts']),
    isSameTried(commit),
  ]);
  // 窓のジョブは mise のタスクを使わない（window.yml が bun を直接呼ぶ）。道具の版と設定とフックだけを比べる
  return same.every(Boolean) && sameMise(before, now, () => true);
}

async function compare(onto = ''): Promise<void> {
  const found = await Bun.$`git describe --tags --abbrev=0 --match ${'v[0-9]*'}`.quiet().nothrow();
  const tag = found.exitCode === 0 ? found.text().trim() : '';
  const base = tag !== '' && (await isSame(tag, BUILD)) ? tag : '';
  const tested =
    (base !== '' && (await isTested(base))) || (onto !== '' && (await isUntouched(onto)));
  console.log(`比べた版: ${tag === '' ? '無し' : tag}`);
  await output('base', base);
  await output('tested', String(tested));
}

/** GitHub の API に聞く。jq が何も返さなければ空 */
async function ask(path: string, jq: string): Promise<string> {
  const said = await Bun.$`gh api ${`repos/${REPO}/${path}`} --jq ${jq}`.text();
  return said.trim();
}

/** その commit で TRIED が全部通っていれば、その実行の番号。無い・落ちた・窓がもう消えたなら空 */
async function triedRun(head: string): Promise<string> {
  const found = await ask(
    `actions/workflows/${TRIED}/runs?head_sha=${head}&event=push&per_page=1`,
    `.workflow_runs[0] | select(.) | select(.head_repository.full_name == "${REPO}") | "\\(.id) \\(.status)"`,
  );
  const [run = '', status = ''] = found.split(' ');
  if (run === '') return '';
  // 実行の全体の結果では見ない。Mac の機械が 1 回でも空かないと、試し直して全部通っても success にならない
  const passed = await ask(
    `actions/runs/${run}/jobs?per_page=100`,
    `any(.jobs[]; .name == "自分の窓（@okeru/webview） / 試す OS の全部で動いた" and .conclusion == "success")`,
  );
  if (passed === 'true') {
    const kept = await ask(
      `actions/runs/${run}/artifacts?per_page=100`,
      `[.artifacts[] | select(.name | startswith("window-"))] | length > 0 and all(.[]; .expired == false)`,
    );
    return kept === 'true' ? run : '';
  }
  if (status === 'completed') return '';
  console.log(`${TRIED} の ${run} が終わるのを待つ`);
  await Bun.sleep(20_000);
  return triedRun(head);
}

/**
 * 信じるのは、この commit になった PR の最後の commit だけ。承認とレビューを受けて main に入った中身なので。
 * そのあと main で窓に関わる所が変わっていたら（取り込まずにマージしたとき）、使わずに試し直す。
 */
async function prepared(): Promise<string> {
  const now = await Bun.$`git rev-parse HEAD`.text();
  const sha = now.trim();
  const head = await ask(
    `commits/${sha}/pulls`,
    `[.[] | select(.merge_commit_sha == "${sha}" and .merged_at != null and .head.repo.full_name == "${REPO}")][0].head.sha // empty`,
  );
  if (head === '') return '';
  await Bun.$`git fetch --quiet --no-tags origin ${head}`;
  const [tried, merged, ...same] = await Promise.all([
    manifestAt(head, 'package.json'),
    manifestAt('HEAD', 'package.json'),
    isSame(head, [`.github/workflows/${TRIED}`]),
    isUntouched(head),
  ]);
  // 版が違うと、Mac で試すかどうかも違うことがある
  return tried.version === merged.version && same.every(Boolean) ? triedRun(head) : '';
}

async function get(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} が ${String(response.status)} を返した`);
  return response;
}

async function take(tag = ''): Promise<void> {
  const version = tag.replace(/^v/u, '');
  const [name = ''] = NAME.split('/').slice(1);
  const folder = await mkdtemp(join(tmpdir(), 'okeru-window-'));
  const [tarball, bundle] = ['package.tgz', 'bundle.jsonl'].map((file) => join(folder, file));
  if (tarball === undefined || bundle === undefined) return;
  const [file, said, commit] = await Promise.all([
    get(`https://registry.npmjs.org/${NAME}/-/${name}-${version}.tgz`),
    get(`https://registry.npmjs.org/-/npm/v1/attestations/${NAME}@${version}`),
    Bun.$`git rev-parse ${`${tag}^{commit}`}`.text(),
  ]);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- npm の API が決めている形
  const { attestations } = (await said.json()) as {
    attestations: { predicateType: string; bundle: unknown }[];
  };
  const provenance = attestations.filter(({ predicateType }) =>
    predicateType.startsWith('https://slsa.dev/provenance/'),
  );
  await Promise.all([
    Bun.write(tarball, file),
    Bun.write(bundle, provenance.map((one) => `${JSON.stringify(one.bundle)}\n`).join('')),
  ]);
  // 前の版の直しだけを出す枝（0.1.x など）から出した版もある
  const onMain = await Bun.$`git merge-base --is-ancestor ${commit.trim()} origin/main`
    .quiet()
    .nothrow();
  const branch = onMain.exitCode === 0 ? 'main' : `${version.split('.').slice(0, 2).join('.')}.x`;
  // その枝の release.yml が、このタグの commit から作った物でなければ、ここで落ちる
  await Bun.$`gh attestation verify ${tarball} --bundle ${bundle} --digest-alg sha512 --repo ${REPO} --signer-workflow ${`${REPO}/.github/workflows/release.yml`} --source-ref ${`refs/heads/${branch}`} --source-digest ${commit.trim()}`;
  await Bun.$`tar -xzf ${tarball} -C ${PACKAGE} --strip-components=2 package/dist/bin`;
  await rm(folder, { recursive: true });
}

const [command, tag] = process.argv.slice(2);
if (command === 'compare') await compare(tag);
else if (command === 'prepared')
  await output(
    'prepared',
    await prepared().catch((error: unknown) => {
      // 分からなければ、Release が自分で組み立てて試す
      console.log(`::warning::先に試した窓を使えるか分からない: ${String(error)}`);
      return '';
    }),
  );
else if (command === 'fetch' && tag !== undefined) await take(tag);
else throw new Error('使い方: bun scripts/window.ts compare [commit] | prepared | fetch <タグ>');
