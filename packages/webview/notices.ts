/**
 * 窓に入る Rust の部品のライセンスを 1 つの文にする。窓を配る人は、部品の著作権の表示も一緒に配る約束になっている。
 * 5 つの組み立て先のどれかに入るものを全部載せる。ビルドのときだけ使うものは入らないので載せない。
 */
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const HOST = join(import.meta.dir, 'host/Cargo.toml');
const OWN = join(import.meta.dir, 'licenses');
const TARGETS = [
  'aarch64-apple-darwin',
  'x86_64-apple-darwin',
  'x86_64-pc-windows-msvc',
  'x86_64-unknown-linux-gnu',
  'aarch64-unknown-linux-gnu',
] as const;
/** これ以外が入ったら止める。増やすのは、配る側に何を求めるかを読んでから */
const FINE = new Set([
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  'Zlib',
  'Unicode-3.0',
  '0BSD',
  'Unlicense',
  'CC0-1.0',
  'BSL-1.0',
]);

type Crate = {
  id: string;
  name: string;
  version: string;
  license: string | null;
  authors: string[];
  repository: string | null;
  manifest_path: string;
};
type Metadata = {
  packages: Crate[];
  resolve: {
    root: string;
    nodes: { id: string; deps: { pkg: string; dep_kinds: { kind: string | null }[] }[] }[];
  };
};

/**
 * MPL-2.0 は、その部品のソースがどこで手に入るかを伝えれば、ほかの部分と一緒に配ってよい（3.2）。一覧の先頭に書く。
 * 部品を書き換えて使うときは、書き換えたソースも出すことになるので、名前で決めておく
 */
const WITH_SOURCE = new Set(['option-ext']);

/** 「A OR B」はどれか 1 つ、「A AND B」は全部が FINE にあればよい */
export function isFine(license: string): boolean {
  const plain = license.replaceAll('/', ' OR ').replaceAll(/[()]/gu, ' ');
  return plain
    .split(/\bAND\b/u)
    .every((part) => part.split(/\bOR\b/u).some((one) => FINE.has(one.trim())));
}

async function cratesFor(target: string): Promise<Crate[]> {
  const text =
    await Bun.$`cargo metadata --format-version 1 --locked --manifest-path ${HOST} --filter-platform ${target}`
      .cwd(import.meta.dir)
      .quiet()
      .text();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- cargo が決めている形（--format-version 1）
  const { packages, resolve } = JSON.parse(text) as Metadata;
  const byId = new Map(resolve.nodes.map((node) => [node.id, node]));
  const seen = new Set<string>();
  const visit = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    byId
      .get(id)
      ?.deps.filter(({ dep_kinds: kinds }) => kinds.some(({ kind }) => kind === null))
      .forEach(({ pkg }) => visit(pkg));
  };
  visit(resolve.root);
  return packages.filter(({ id }) => seen.has(id) && id !== resolve.root);
}

async function textsOf({ name, license, manifest_path: manifest }: Crate): Promise<string[]> {
  const folder = dirname(manifest);
  const files = await readdir(folder, { withFileTypes: true });
  const own = files.filter(
    (file) =>
      file.isFile() && /^(?:licen[cs]e|copying|copyright|notice|unlicense)/iu.test(file.name),
  );
  // 文が入っていない部品がある。MIT を選べるなら MIT の文を載せる（著作者は一覧に出る）
  const paths = own.map((file) => join(folder, file.name)).toSorted();
  if (paths.length === 0 && /\bMIT\b/u.test(license ?? '')) paths.push(join(OWN, 'MIT.txt'));
  // WebView2 を呼ぶ Microsoft の部品（WebView2LoaderStatic.lib）が窓に入る。文は NuGet の Microsoft.Web.WebView2 の LICENSE.txt
  if (name === 'webview2-com-sys') paths.push(join(OWN, 'WebView2.txt'));
  if (paths.length === 0) throw new Error(`${name} のライセンスの文が無い`);
  const texts = await Promise.all(paths.map((path) => readFile(path, 'utf8')));
  return texts.map((text) => text.replaceAll('\r\n', '\n').trim()).filter((text) => text !== '');
}

export async function notices(): Promise<string> {
  // 先に 1 回だけ動かす。rust-toolchain.toml の版がまだ無いと、下の 5 つが同時に入れようとしてぶつかる
  await Bun.$`cargo fetch --locked --manifest-path ${HOST}`.cwd(import.meta.dir).quiet();
  const all = await Promise.all(TARGETS.map(cratesFor));
  const crates = [...new Map(all.flat().map((crate) => [crate.id, crate])).values()].toSorted(
    (one, other) =>
      one.name.localeCompare(other.name, 'en') || one.version.localeCompare(other.version, 'en'),
  );
  const withSource = crates.filter(
    ({ name, license }) => WITH_SOURCE.has(name) && license === 'MPL-2.0',
  );
  const bad = crates.filter(
    (crate) => !withSource.includes(crate) && (crate.license === null || !isFine(crate.license)),
  );
  if (bad.length > 0)
    throw new Error(
      `配ってよいか分からないライセンス: ${bad.map(({ name, license }) => `${name}（${license ?? '無し'}）`).join('、')}`,
    );

  // 同じ文は 1 回だけ載せる
  const users = new Map<string, string[]>();
  const listed = await Promise.all(
    crates.map(async (crate) => ({ crate, texts: await textsOf(crate) })),
  );
  listed.forEach(({ crate, texts }) => {
    texts.forEach((text) => {
      users.set(text, [...(users.get(text) ?? []), `${crate.name} ${crate.version}`]);
    });
  });
  const line = '-'.repeat(80);
  const list = listed.map(({ crate }) => {
    const by = crate.authors.length > 0 ? `, by ${crate.authors.join(', ')}` : '';
    return `${crate.name} ${crate.version} (${crate.license ?? ''})${by} ${crate.repository ?? ''}`.trim();
  });
  return [
    'The window of this app is made with okeru (https://github.com/aozame-io/okeru, MIT) and the parts below.',
    'It also has parts of the standard library of Rust (https://github.com/rust-lang/rust, MIT or Apache-2.0).',
    ...withSource.map(
      ({ name, version }) =>
        `${name} is under the MPL-2.0 and was not changed. Its source: https://crates.io/crates/${name}/${version}`,
    ),
    '',
    ...list,
    ...[...users].flatMap(([text, names]) => ['', line, names.join(', '), line, '', text]),
    '',
  ].join('\n');
}
