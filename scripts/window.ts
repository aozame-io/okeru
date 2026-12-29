/**
 * 前に公開した窓（packages/webview の Rust の部分）を使い回せるかを決めて、取ってくる。
 * .github/workflows の ci.yml・release.yml・window.yml が使う。依存のパッケージは使わない（release.yml は bun だけを入れる）。
 *
 *   bun scripts/window.ts compare      一番近い版のタグと比べる（GITHUB_OUTPUT に次の 2 つ）
 *                                      base:   窓の組み立てに使う物が同じなら、その版のタグ。違えば空
 *                                      tested: 窓の試験に関わる物が全部同じで、その版で試してあれば true
 *   bun scripts/window.ts fetch <タグ> その版の 4 つの窓を npm から取り、このリポジトリの Release が作った物だと確かめて bin/ に置く
 */
import { appendFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';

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
/** 窓の試験に関わらない物。*.test.ts は、CI の「検査と試験」がいつも動かす。package.json は下で、版を除いて比べる */
const APART = ['README.md', 'package.json', 'tests/*.test.ts'].map(
  (path) => `:(exclude)${PACKAGE}/${path}`,
);

/** packages/webview は、npm に出すときに packages/pwa の一部を取り込む。そのファイルを import から探す */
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
      const own = imports.filter(({ path }) => path.startsWith('.'));
      return Promise.all(own.map(({ path }) => Bun.resolve(path, resolve(dirname(file)))));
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
  const [before, now] = await Promise.all([manifestAt(tag, path), manifestAt('HEAD', path)]);
  return Bun.deepEquals({ ...before, version: '' }, { ...now, version: '' });
}

async function isTested(tag: string): Promise<boolean> {
  const { version } = await manifestAt('HEAD', 'package.json');
  // alpha では Mac で動かしていない（release.yml）。beta からは、ここで初めて Mac でも試す
  if (tag.includes('-alpha.') && !version.includes('-alpha.')) return false;
  const listed = await Bun.$`git ls-files ${`${PACKAGE}/*.ts`}`.text();
  const own = listed.split(/\s+/u).filter((path) => path !== '');
  const same = await Promise.all([
    isSame(tag, [PACKAGE, 'tsconfig.json', ...(await outside(own)), ...APART]),
    // 根元には、組み立てに使う Bun の版が、packages/pwa には、取り込む部品（Valibot）の版がある
    ...['package.json', 'packages/pwa/package.json', `${PACKAGE}/package.json`].map((path) =>
      isSameManifest(tag, path),
    ),
  ]);
  return same.every(Boolean);
}

async function compare(): Promise<void> {
  const found = await Bun.$`git describe --tags --abbrev=0 --match ${'v[0-9]*'}`.quiet().nothrow();
  const tag = found.exitCode === 0 ? found.text().trim() : '';
  const base = tag !== '' && (await isSame(tag, BUILD)) ? tag : '';
  const tested = base !== '' && (await isTested(base));
  const said = `base=${base}\ntested=${String(tested)}\n`;
  const output = process.env['GITHUB_OUTPUT'];
  if (output !== undefined) await appendFile(output, said);
  console.log(`比べた版: ${tag === '' ? '無し' : tag}\n${said}`);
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
  // main の release.yml が、このタグの commit から作った物でなければ、ここで落ちる
  await Bun.$`gh attestation verify ${tarball} --bundle ${bundle} --digest-alg sha512 --repo ${REPO} --signer-workflow ${`${REPO}/.github/workflows/release.yml`} --source-ref refs/heads/main --source-digest ${commit.trim()}`;
  await Bun.$`tar -xzf ${tarball} -C ${PACKAGE} --strip-components=2 package/dist/bin`;
  await rm(folder, { recursive: true });
}

const [command, tag] = process.argv.slice(2);
if (command === 'compare') await compare();
else if (command === 'fetch' && tag !== undefined) await take(tag);
else throw new Error('使い方: bun scripts/window.ts compare | fetch <タグ>');
