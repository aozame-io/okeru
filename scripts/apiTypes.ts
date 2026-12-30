/**
 * API のページにある型の部分（```typescript）を、公開している関数の型から書く。関数の型を変えたら `mise run docs:api` で書き直す。
 * 説明は人が書く。書き忘れと、型とのずれは tests/apiPages.test.ts が見る。
 */
import { join, posix } from 'node:path';

const ROOT = join(import.meta.dir, '..');

/** 関数の説明があるページ。`entry` が公開している関数を、`pages` に分けて書く */
export const API = [
  { entry: 'packages/pwa/src/page.ts', pages: ['pwa/api/page.md'] },
  {
    entry: 'packages/webview/src/inPage.ts',
    pages: [
      'webview/api/windows.md',
      'webview/api/menus.md',
      'webview/api/computer.md',
      'webview/api/programs.md',
    ],
  },
] as const;
export const FOLDERS = ['docs', 'docs/ja'] as const;

type Statement = { name: string; isType: boolean; text: string; about: string };
/** 1つのファイルの型の宣言。次の行が字下げでも閉じる括弧でもない所までが、1つの宣言 */
const statementsIn = (text: string): Statement[] =>
  Array.from(
    text.matchAll(
      /^(?<about>\/\*\*(?:(?!\*\/)[\s\S])*\*\/\n)?(?:export )?(?:declare )?(?<kind>function|const|type) (?<name>\w+)[\s\S]*?;$(?!\n[\s}])/gmu,
    ),
    ({ 0: whole, groups = {} }) => ({
      name: groups['name'] ?? '',
      isType: groups['kind'] === 'type',
      about: groups['about'] ?? '',
      text: whole
        .slice(groups['about']?.length ?? 0)
        .replaceAll(/^ *\/\*\*[\s\S]*?\*\/\n/gmu, '')
        .replace(/^(?:export )?(?:declare )?/u, ''),
    }),
  );

/** どの型を、どのファイルから import しているか。同じ名前の型が、ほかのファイルにもある */
const importsIn = (text: string, path: string): Map<string, string> =>
  new Map(
    Array.from(
      text.matchAll(/^import (?:type )?\{([^}]*)\} from '(\.[^']+)'/gmu),
      ([, names = '', to = '']) => {
        const file = posix.join(posix.dirname(path), to.replace(/\.js$/u, '.d.ts'));
        return Array.from(names.matchAll(/\w+(?=\s*(?:,|$))/gu), ([name]) => [name, file] as const);
      },
    ).flat(),
  );

/** `const a: (b: C) => D;` も、分けて受け取る引数も、ただの関数として見せる */
const asFunction = (text: string): string =>
  text
    .replace(/^const (\w+): (<[^(]*>)?(\([\s\S]*\)) => ([\s\S]*);$/u, 'function $1$2$3: $4;')
    .replaceAll(/([(,]\s*)\{[^{}:;]*\}(\??): /gu, '$1options$2: ');

export type Shown = { code: string; about: string };
export type Types = (name: string, known: Set<string>) => Shown;
/** 関数の型と、それが使う型。`known` にある型は、同じページにもう書いてある */
export async function typesOf(entry: string): Promise<Types> {
  const built = await Bun.build({ entrypoints: [join(ROOT, entry)], target: 'node', dts: true });
  const files = await Promise.all(
    built.outputs
      .filter(({ kind }) => kind === 'declaration')
      .map(async (file) => {
        const text = await file.text();
        const path = posix.normalize(file.path.replaceAll('\\', '/'));
        return { path, all: statementsIn(text), from: importsIn(text, path) };
      }),
  );
  const own = posix.basename(entry, '.ts');
  /** 入口と、入口が公開しているもの。同じ名前の、中で使う関数は見ない */
  const isOwn = (path: string): boolean =>
    path === `${own}.d.ts` || path.startsWith(`${own}/`) || path.startsWith(`./${own}`);
  type File = (typeof files)[number];
  const find = (name: string, from: File): { found: Statement; file: File } | undefined =>
    [from, ...files.filter(({ path }) => path === from.from.get(name)), ...files]
      .map((file) => ({ file, found: file.all.find((one) => one.isType && one.name === name) }))
      .find((one): one is { file: File; found: Statement } => one.found !== undefined);
  /** 選べる値の一覧から作った型は、値を並べる */
  const written = ({ text }: Statement, file: File): string =>
    text.replaceAll(/\(typeof (\w+)\)\[number\]/gu, (whole, list: string) => {
      const values = file.all.find(({ name }) => name === list)?.text.match(/'[^']*'/gu);
      return values?.join(' | ') ?? whole;
    });
  /** 使っている型を、`into` に足していく */
  const gather = (text: string, file: File, known: Set<string>, into: string[]): void => {
    text.match(/\b[A-Z]\w+/gu)?.forEach((name) => {
      const one = known.has(name) ? undefined : find(name, file);
      if (one === undefined) return;
      known.add(name);
      const code = written(one.found, one.file);
      into.push(code);
      gather(code, one.file, known, into);
    });
  };

  return (name, known) => {
    const file = files.find(
      ({ path, all }) => isOwn(path) && all.some((one) => !one.isType && one.name === name),
    );
    if (file === undefined) throw new Error(`${entry} has no ${name}()`);
    const all = file.all.filter((one) => !one.isType && one.name === name);
    const code = all.map(({ text }) => asFunction(text)).join('\n');
    // 型の引数は、ほかの所にある同じ名前の型ではない
    const given = Array.from(code.matchAll(/[<,] ?(\w+)(?= extends|[,>][^()]*\()/gu), (m) => m[1]);
    const seen = new Set([...known, ...given.map((one = '') => one)]);
    const before = new Set(seen);
    const types: string[] = [];
    gather(code, file, seen, types);
    seen.difference(before).forEach((one) => {
      known.add(one);
    });
    return { code: [code, ...types].join('\n\n'), about: all.map(({ about }) => about).join('') };
  };
}

const SECTION =
  /^### `(?<name>\w+)\(\)`\n(?:\n```typescript\n(?<code>[\s\S]*?)```\n)?(?<text>[\s\S]*?)(?=^#{1,3} |$(?![\s\S]))/gmu;
export type Section = { name: string; code: string; text: string };
/** 関数ごとの節。見出しは `### `名前()`` */
export const sectionsIn = (page: string): Section[] =>
  Array.from(page.matchAll(SECTION), ({ groups = {} }) => ({
    name: groups['name'] ?? '',
    code: groups['code'] ?? '',
    text: groups['text'] ?? '',
  }));

/** 型の部分を書き直したページ */
export function withTypes(page: string, types: Types): string {
  const known = new Set<string>();
  return page.replaceAll(
    SECTION,
    (_, name: string, _code: string | undefined, text: string) =>
      `### \`${name}()\`\n\n\`\`\`typescript\n${types(name, known).code}\n\`\`\`\n${text}`,
  );
}

if (import.meta.main) {
  const written = API.map(async ({ entry, pages }) => {
    const types = await typesOf(entry);
    const files = FOLDERS.flatMap((folder) => pages.map((page) => join(ROOT, folder, page)));
    await Promise.all(
      files.map(async (file) => {
        await Bun.write(file, withTypes(await Bun.file(file).text(), types));
      }),
    );
    return files;
  });
  const files = await Promise.all(written);
  await Bun.$`bun fmt --no-script ${files.flat()}`;
}
