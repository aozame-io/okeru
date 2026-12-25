/**
 * 版を上げて npm に出す（.github/workflows/release.yml。手順は docs/RELEASE.md）。soroe の scripts/release.ts と同じ流れ。
 *
 *   bun scripts/release.ts version <上げ方>   version を上げる（mise run release:version）。patch / minor / major /
 *                                             alpha / beta / rc / x.y.z / x.y.z-beta.N など
 *   bun scripts/release.ts check              version の形と、一般公開の前に出してよい版かを見る（lint:deps）
 *   bun scripts/release.ts step <前の版>      前の版と npm に出ている版の次に出してよい版か（数字が飛んだら落とす）
 *   bun scripts/release.ts step-main          origin/main の版と比べて step する（lint:deps。比べられなければ飛ばす）
 *   bun scripts/release.ts plan               npm にまだ無い版かを見る（GITHUB_OUTPUT に publish・url）
 *   bun scripts/release.ts publish            npm に出す（もう出ていれば何もしない）
 *   bun scripts/release.ts retag              古い版を指す dist-tag を、この版に寄せる
 *   bun scripts/release.ts release            タグ v<版> と GitHub のリリースを作る（無ければ）
 *
 * publish から後ろは「npm とタグの今の状態」を見て足りない分だけを行うので、途中で落ちても同じコマンドでやり直せる。
 * 依存のパッケージは使わない（release.yml の version・release ジョブは bun だけを入れる）。
 */
import { appendFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import {
  allowedBeforePublic,
  allowedNext,
  distTag,
  nextVersion,
  previousOf,
  tagsToMove,
  VERSION_RE,
} from './releaseVersion';

/** 一般公開（正式版の 0.1.0）をしたか。出すと決めたときに、版上げと同じ PR で true にする */
const PUBLIC_RELEASE = false;

process.chdir(resolve(import.meta.dir, '..'));

type Manifest = { name: string; version: string; workspaces?: string[] };

async function manifest(): Promise<Manifest> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 自分の package.json
  return (await Bun.file('package.json').json()) as Manifest;
}
const { name, version } = await manifest();

function fail(message: string): never {
  console.error(`::error::${message}`);
  process.exit(1);
}

/** 公開直後の 404 を CDN に覚えさせない */
function registry(path: string): Promise<Response> {
  return fetch(`https://registry.npmjs.org/${path}`, { headers: { 'Cache-Control': 'no-cache' } });
}

async function isPublished(): Promise<boolean> {
  const response = await registry(`${name}/${version}`);
  await response.body?.cancel();
  if (response.status !== 200 && response.status !== 404)
    throw new Error(`npm が ${String(response.status)} を返した`);
  return response.status === 200;
}

/** 出した直後の npm は数分 404 を返すので、見えるまで最大 10 分待つ */
async function waitUntilPublished(): Promise<void> {
  // oxlint-disable-next-line no-restricted-syntax -- 間を空けて見に行き、見えたところで止める
  for (let left = 40; left > 0; left -= 1) {
    // oxlint-disable-next-line no-await-in-loop -- 間を空けて見に行く
    if (await isPublished()) return;
    // oxlint-disable-next-line no-await-in-loop -- 同上
    await Bun.sleep(15_000);
  }
  fail(`${name}@${version} が npm に見えない。見えてから Release を手で起動し直す`);
}

/** npm に出ている版の全部。読めないときは止める（空として扱うと、版の検査が別の答えになる） */
async function publishedVersions(): Promise<string[]> {
  const response = await registry(name);
  if (!response.ok) throw new Error(`npm が ${String(response.status)} を返した`);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- npm の API が決めている形
  const { versions } = (await response.json()) as { versions: Record<string, unknown> };
  return Object.keys(versions);
}

async function mainVersion(): Promise<string | undefined> {
  const shown = await Bun.$`git show origin/main:package.json`.quiet().nothrow();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 自分の package.json
  return shown.exitCode === 0 ? (shown.json() as Manifest).version : undefined;
}

function check(): void {
  if (!VERSION_RE.test(version))
    fail(`version は x.y.z か x.y.z-(alpha|beta|rc).N の形にする（いま: ${version}）`);
  // oxlint-disable-next-line typescript/no-unnecessary-condition -- 一般公開までは定数
  if (!PUBLIC_RELEASE && !allowedBeforePublic(version))
    fail(`一般公開まで ${version} は出せない（scripts/release.ts の PUBLIC_RELEASE）`);
}

function follows(published: string[]): void {
  if (!allowedNext(published, version, PUBLIC_RELEASE))
    fail(
      `${version} は出せない（数字が飛んでいるか、戻っているか、もう出ている）。mise run release:version -- <patch|alpha|beta|rc> で上げる`,
    );
}

async function step(previous = ''): Promise<void> {
  if (version === previous) return;
  const published = await publishedVersions();
  // 前の版（main の版）は、マージされただけでまだ npm に無いことがある
  follows(previous === '' || previous === '0.0.0' ? published : [...published, previous]);
}

async function stepMain(): Promise<void> {
  const base = await mainVersion();
  if (base === undefined || base === version) return;
  try {
    await step(base);
  } catch (error) {
    // 手元の検査は npm に届かなくても通す。PR（release-gate.yml）と Release では落とす
    console.log(`版の進み方は見ない: ${String(error)}`);
  }
}

async function bump(how = ''): Promise<void> {
  const known = [...(await publishedVersions()), (await mainVersion()) ?? version];
  const next = nextVersion(known, how, PUBLIC_RELEASE);
  if (next === undefined)
    fail(`「${how}」で上げられる版が無い（docs/RELEASE.md の「版の上げ方」）`);
  await Bun.$`npm version ${next} --no-git-tag-version --ignore-scripts --no-workspaces-update`.quiet();
  await Bun.$`bun install`.quiet();
  console.log(`${version} → ${next}（npm の dist-tag: ${distTag(next)}）`);
}

/** 出してよい版かを見て、もう出ているかを返す */
async function verified(): Promise<boolean> {
  check();
  if (await isPublished()) return true;
  follows(await publishedVersions());
  return false;
}

async function plan(): Promise<void> {
  const done = await verified();
  const url = `https://www.npmjs.com/package/${name}/v/${version}`;
  const output = process.env['GITHUB_OUTPUT'];
  if (output !== undefined) await appendFile(output, `publish=${String(!done)}\nurl=${url}\n`);
  console.log(`${name}@${version}: ${done ? 'もう npm にある' : 'これから出す'}`);
}

async function publish(): Promise<void> {
  if (await verified()) return;
  // 開発用の workspaces は外して出す（残すと yarn 1 が入れるときに警告を出す）
  const { workspaces: _, ...published } = await manifest();
  await Bun.write('package.json', `${JSON.stringify(published, null, 2)}\n`);
  await Bun.$`npm publish --access public --ignore-scripts --provenance --tag ${distTag(version)}`;
}

async function retag(): Promise<void> {
  const response = await registry(`-/package/${name}/dist-tags`);
  if (!response.ok) throw new Error(`npm が ${String(response.status)} を返した`);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- npm の API が決めている形
  const moved = tagsToMove((await response.json()) as Record<string, string>, version);
  if (moved.length === 0) return;
  await waitUntilPublished();
  // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ。どこで落ちたか分かるように
  for (const tag of moved) {
    // oxlint-disable-next-line no-await-in-loop -- 1 つずつ。どこで落ちたか分かるように
    await Bun.$`npm dist-tag add ${`${name}@${version}`} ${tag}`;
  }
}

async function release(): Promise<void> {
  await waitUntilPublished();
  const tag = `v${version}`;
  const view = await Bun.$`gh release view ${tag}`.quiet().nothrow();
  if (view.exitCode === 0) return;
  const flags = version.includes('-') || version.startsWith('0.0.') ? ['--prerelease'] : [];
  const previous = previousOf(await publishedVersions(), version);
  const since = previous === undefined ? [] : ['--notes-start-tag', `v${previous}`];
  await Bun.$`gh release create ${tag} --target ${process.env['GITHUB_SHA'] ?? ''} --title ${tag} --generate-notes ${since} ${flags}`;
}

const commands: Record<string, (argument?: string) => void | Promise<void>> = {
  version: bump,
  check,
  step,
  'step-main': stepMain,
  plan,
  publish,
  retag,
  release,
};
const [command = '', argument] = process.argv.slice(2);
const run = commands[command];
if (run === undefined) fail(`使い方: bun scripts/release.ts ${Object.keys(commands).join(' | ')}`);
await run(argument);
