/**
 * packages/* を同じ版でそろえて npm に出す（.github/workflows/release.yml。手順は docs/RELEASE.md）。soroe の scripts/release.ts と同じ流れ。
 * 版の元は根元の package.json の version。`private: true` のパッケージは、版だけそろえて出さない。
 *
 *   bun scripts/release.ts version <上げ方>   全部の version を上げる（mise run release:version）。patch / minor / major /
 *                                             alpha / beta / rc / x.y.z / x.y.z-beta.N など
 *   bun scripts/release.ts check              version の形とそろい方、一般公開の前に出してよい版かを見る（lint:deps）
 *   bun scripts/release.ts step <前の版>      前の版と npm に出ている版の次に出してよい版か（数字が飛んだら落とす）
 *   bun scripts/release.ts step-main          origin/main の版と比べて step する（lint:deps。比べられなければ飛ばす）
 *   bun scripts/release.ts plan               npm にまだ無い版かを見る（GITHUB_OUTPUT に publish・url・tag）
 *   bun scripts/release.ts approved           正式版なら、GITHUB_SHA になった PR を人が承認したかを見る（無ければ落とす）
 *   bun scripts/release.ts pack               公開するパッケージを、1 つずつ packed/ に固める
 *   bun scripts/release.ts publish            まだ出ていないパッケージを、packed/ から npm に出す
 *   bun scripts/release.ts retag              古い版を指す dist-tag を、この版に寄せる
 *   bun scripts/release.ts release            タグ v<版> と GitHub のリリースを作る（無ければ）
 *
 * publish から後ろは「npm とタグの今の状態」を見て足りない分だけを行うので、途中で落ちても同じコマンドでやり直せる。
 * 依存のパッケージは使わない（release.yml の version・publish・release ジョブは、依存を入れない）。
 */
import { appendFile, mkdir, readdir, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

import { tagCommands } from './installCommands';
import { requireApproval } from './releaseApproval';
import { notesOf } from './releaseNotes';
import {
  type Manifest,
  manifestFrom,
  type PackageName,
  tagsFrom,
  versionsFrom,
} from './releaseRead';
import {
  allowedBeforePublic,
  allowedNext,
  distTag,
  nextVersion,
  previousOf,
  tagsToMove,
  VERSION_RE,
} from './releaseVersion';

/** 一般公開（正式版の 0.1.0）をしたか。0.1.0 の版上げと同じ PR で true にした（あおきさんの決定、2026-12-29） */
const PUBLIC_RELEASE = true;

process.chdir(resolve(import.meta.dir, '..'));

/** リリースの顔になるパッケージ。版の進み方はこれで見て、環境の URL もこれのページにする */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- ここで決めている名前
const MAIN = '@okeru/pwa' as PackageName;

type Package = Manifest & { folder: string };

const read = async (folder: string): Promise<Package> => ({
  ...manifestFrom(await Bun.file(join(folder, 'package.json')).json(), folder),
  folder,
});
const { version } = await read('.');
const folders = await readdir('packages');
const packages = await Promise.all(folders.toSorted().map((name) => read(join('packages', name))));
const released = packages.filter((one) => one.private !== true);

function fail(message: string): never {
  console.error(`::error::${message}`);
  process.exit(1);
}

/** 公開直後の 404 を CDN に覚えさせない */
function registry(path: string): Promise<Response> {
  return fetch(`https://registry.npmjs.org/${path}`, { headers: { 'Cache-Control': 'no-cache' } });
}

async function isPublished(name: PackageName): Promise<boolean> {
  const response = await registry(`${name}/${version}`);
  await response.body?.cancel();
  if (response.status !== 200 && response.status !== 404)
    throw new Error(`npm が ${String(response.status)} を返した`);
  return response.status === 200;
}

async function unpublished(): Promise<Package[]> {
  const there = await Promise.all(released.map(({ name }) => isPublished(name)));
  return released.filter((_, at) => there[at] === false);
}

/** 出した直後の npm は数分 404 を返すので、全部見えるまで最大 10 分待つ */
async function waitUntilPublished(): Promise<void> {
  // oxlint-disable-next-line no-restricted-syntax -- 間を空けて見に行き、見えたところで止める
  for (let left = 40; left > 0; left -= 1) {
    // oxlint-disable-next-line no-await-in-loop -- 間を空けて見に行く
    const missing = await unpublished();
    if (missing.length === 0) return;
    // oxlint-disable-next-line no-await-in-loop -- 同上
    await Bun.sleep(15_000);
  }
  fail(`${version} が npm に見えない。見えてから Release を手で起動し直す`);
}

/** npm に出ている版。名前がまだ無ければ undefined。読めないときは止める（空として扱うと、版の検査が別の答えになる） */
async function versionsOf(name: PackageName): Promise<string[] | undefined> {
  const response = await registry(name);
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`npm が ${String(response.status)} を返した`);
  return versionsFrom(await response.json());
}

async function publishedVersions(): Promise<string[]> {
  return (await versionsOf(MAIN)) ?? [];
}

async function mainVersion(): Promise<string | undefined> {
  const shown = await Bun.$`git show origin/main:package.json`.quiet().nothrow();
  return shown.exitCode === 0 ? manifestFrom(shown.json(), 'origin/main').version : undefined;
}

function check(): void {
  const apart = packages.filter((one) => one.version !== version);
  if (apart.length > 0)
    fail(`${apart.map(({ folder }) => folder).join('・')} の version を ${version} にそろえる`);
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
  await Promise.all(
    ['.', ...packages.map(({ folder }) => folder)].map(async (folder) => {
      const file = join(folder, 'package.json');
      const text = await Bun.file(file).text();
      await Bun.write(file, text.replace(`"version": "${version}"`, `"version": "${next}"`));
    }),
  );
  await tagCommands('.', next);
  await Bun.$`bun install`.quiet();
  console.log(`${version} → ${next}（npm の dist-tag: ${distTag(next)}）`);
  console.log(`枝の名前は release/${next} にする（マージの前に、全部の OS で窓を試しておくため）`);
}

/** 出してよい版かを見て、まだ出ていないパッケージを返す */
async function verified(): Promise<Package[]> {
  check();
  const left = await unpublished();
  // 途中まで出て止まったときは、同じ版で続きから出す
  if (left.length === released.length && left.length > 0) follows(await publishedVersions());
  const names = await Promise.all(
    left.map(async ({ name }) => ((await versionsOf(name)) === undefined ? [name] : [])),
  );
  const missing = names.flat();
  if (missing.length > 0)
    fail(
      `${missing.join('・')} が npm に無い。先に名前を作る（docs/RELEASE.md の「npm への認証」）`,
    );
  return left;
}

async function plan(): Promise<void> {
  const left = await verified();
  const url = `https://www.npmjs.com/package/${MAIN}/v/${version}`;
  const output = process.env['GITHUB_OUTPUT'];
  if (output !== undefined)
    await appendFile(
      output,
      `publish=${String(left.length > 0)}\nurl=${url}\ntag=${distTag(version)}\n`,
    );
  console.log(`${version}: これから出すのは ${left.map(({ name }) => name).join('・') || '無し'}`);
}

/** 固めた物を置く所 */
const PACKED = resolve('packed');
const tarballOf = ({ name }: Package): string =>
  join(PACKED, `${name.replace('@', '').replace('/', '-')}-${version}.tgz`);

async function pack(): Promise<void> {
  // npm は files に書いた物が無くても黙って出す。1 つでも欠けていたら、どれも出さない
  const missing = await Promise.all(
    released.flatMap(({ folder, files = [] }) =>
      files.map(async (file) => {
        const found = await stat(join(folder, file)).catch(() => undefined);
        return found === undefined ? [join(folder, file)] : [];
      }),
    ),
  );
  if (missing.flat().length > 0) fail(`${missing.flat().join('・')} が無い`);
  await mkdir(PACKED, { recursive: true });
  // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ。どこで落ちたか分かるように
  for (const one of released) {
    // oxlint-disable-next-line no-await-in-loop -- 同上
    await Bun.$`bun pm pack --ignore-scripts --filename ${tarballOf(one)}`.cwd(one.folder);
  }
}

/** 固めた物が、この版のそのパッケージか。1 つでも違えば、どれも出さない */
async function checkPacked(one: Package): Promise<void> {
  const file = tarballOf(one);
  const inside = manifestFrom(
    await Bun.$`tar -xzOf ${file} package/package.json`.json(),
    basename(file),
  );
  if (inside.name !== one.name || inside.version !== version)
    fail(`${basename(file)} の中身が ${inside.name}@${inside.version} になっている`);
}

async function publish(): Promise<void> {
  const left = await verified();
  await Promise.all(left.map(checkPacked));
  // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ。どこで落ちたか分かるように
  for (const one of left) {
    // oxlint-disable-next-line no-await-in-loop -- 同上
    await Bun.$`npm publish ${tarballOf(one)} --access public --ignore-scripts --provenance --tag ${distTag(version)}`;
  }
}

async function retag(): Promise<void> {
  const moves = await Promise.all(
    released.map(async ({ name }) => {
      const response = await registry(`-/package/${name}/dist-tags`);
      if (!response.ok) throw new Error(`npm が ${String(response.status)} を返した`);
      return tagsToMove(tagsFrom(await response.json()), version).map((tag) => ({ name, tag }));
    }),
  );
  if (moves.flat().length === 0) return;
  await waitUntilPublished();
  // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ。どこで落ちたか分かるように
  for (const { name, tag } of moves.flat()) {
    // oxlint-disable-next-line no-await-in-loop -- 同上
    await Bun.$`npm dist-tag add ${`${name}@${version}`} ${tag}`;
  }
}

/** 新着情報に書いた、この版の節。GitHub が作る PR の一覧の前に置く */
async function notes(): Promise<string> {
  const sections = await Promise.all(
    released.map(async ({ name }) => {
      const folder = name.replace('@okeru/', '');
      const page = await Bun.file(join('docs', folder, 'whats-new.md')).text();
      const said = notesOf(page, version, folder);
      return said === undefined ? [] : [`## ${name}\n\n${said}`];
    }),
  );
  return sections.flat().join('\n\n');
}

async function release(): Promise<void> {
  await waitUntilPublished();
  const tag = `v${version}`;
  const view = await Bun.$`gh release view ${tag}`.quiet().nothrow();
  if (view.exitCode === 0) return;
  const flags = version.includes('-') || version.startsWith('0.0.') ? ['--prerelease'] : [];
  const previous = previousOf(await publishedVersions(), version);
  const since = previous === undefined ? [] : ['--notes-start-tag', `v${previous}`];
  await Bun.$`gh release create ${tag} --target ${process.env['GITHUB_SHA'] ?? ''} --title ${tag} --notes ${await notes()} --generate-notes ${since} ${flags}`;
}

const commands: Record<string, (argument?: string) => void | Promise<void>> = {
  version: bump,
  check,
  step,
  'step-main': stepMain,
  plan,
  approved: () => requireApproval(version, fail),
  pack,
  publish,
  retag,
  release,
};
const [command = '', argument] = process.argv.slice(2);
const run = commands[command];
if (run === undefined) fail(`使い方: bun scripts/release.ts ${Object.keys(commands).join(' | ')}`);
await run(argument);
