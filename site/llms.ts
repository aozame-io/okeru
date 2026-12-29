/**
 * AI が読むガイド。どちらの言語にもある。作りは najimu のサイトに合わせた。
 * - ページごとの Markdown: docs/ のページの頭に、どのパッケージのどの版かを書き、リンクを絶対 URL にしたもの。
 *   「ページをコピー」（.vitepress/theme/PageCopy.ts）がコピーするのもこれ
 * - パッケージごとの llms.txt: ページの一覧（https://llmstxt.org）。目次（pages.ts）から作るので、足すものは無い
 * - 入口の llms.txt: パッケージごとの llms.txt への案内
 */
import { join, posix } from 'node:path';

import { ENGLISH, JAPANESE, type Locale } from './locales';
import { REPO, SITE } from './meta';
import {
  addressOf,
  DOCS,
  fileOf,
  GUIDES,
  HOMES,
  LANGUAGES,
  NAMES,
  PAGES,
  sidebar,
  titleIn,
  type Guide,
} from './pages';

type Language = (typeof LANGUAGES)[number];

const LLMS_FILE = 'llms.txt';

const wordsOf = ({ code }: Language): Locale => (code === 'ja' ? JAPANESE : ENGLISH);
const homeOf = ({ at }: Language): string => SITE + at.slice(1);
/** 画面と同じ名前で、画像はリポジトリに置いてあるものを指す */
const IMAGES = `${REPO.replace('github.com', 'raw.githubusercontent.com')}/main/docs/`;
/** トップページは絵とボタンの画面なので、Markdown にしない */
const WRITTEN = new Set(PAGES.filter((page) => !HOMES.includes(page)).map(fileOf));

/** ページの外に貼っても開ける URL。ガイドのページへは、同じ Markdown のまま渡す */
function absolute(href: string, file: string): string {
  if (/^[a-z][\w+.-]*:/iu.test(href)) return href;
  const [path = '', anchor] = href.split('#');
  const to = path === '' ? file : posix.join(posix.dirname(file), path);
  if (!to.endsWith('.md')) return (to.startsWith('images/') ? IMAGES : SITE) + to;
  const page = WRITTEN.has(to.replace(/^ja\//u, '')) ? to : addressOf(to.replace(/\.md$/u, ''));
  return SITE + page + (anchor === undefined ? '' : `#${anchor}`);
}

type Source = {
  /** docs/ の中の場所（`ja/pwa/offline.md`） */
  file: string;
  name: Guide;
  version: string;
  text: string;
};

/** 1 ページの Markdown */
export function pageMarkdown({ file, name, version, text }: Source): string {
  const body = text
    // 奇数番目がコード
    .split(/^([> ]*```[^\n]*\n.*?^[> ]*```)$/gmsu)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part.replaceAll(/\]\(([^\s()]+)\)/gu, (_, href: string) => `](${absolute(href, file)})`),
    )
    .join('')
    .trim();
  return [
    '---',
    `title: ${JSON.stringify(titleIn(text) ?? file)}`,
    `package: "@okeru/${name}"`,
    `version: "${version}"`,
    `url: ${SITE}${addressOf(file.replace(/\.md$/u, ''))}`,
    '---',
    '',
    body,
    '',
  ].join('\n');
}

/** 1 つのパッケージの、ページの一覧 */
export function packageLlms(language: Language, name: Guide, version: string): string {
  const words = wordsOf(language);
  const sections = (sidebar(language)[`${language.at}${name}/`] ?? []).map(({ text, items }) =>
    [
      `## ${text}`,
      '',
      ...items.map((item) => {
        const page = item.link.slice(1).replace(/\/$/u, '/index');
        return `- [${item.text}](${SITE}${fileOf(page)})`;
      }),
    ].join('\n'),
  );
  return [
    `# @okeru/${name}`,
    `> ${words.descriptions[name]}`,
    words.markdown.about.replace('{package}', `@okeru/${name} ${version}`),
    ...sections,
    '',
  ].join('\n\n');
}

/** 入口。使う方のパッケージの一覧だけを読めるように、ページは並べない */
export function rootLlms(language: Language): string {
  const words = wordsOf(language);
  return [
    '# okeru',
    `> ${words.description}`,
    `## ${words.nav.packages}`,
    NAMES.map(
      (name) =>
        `- [@okeru/${name}](${homeOf(language)}${name}/${LLMS_FILE}): ${words.descriptions[name]}`,
    ).join('\n'),
    `## ${words.markdown.languages}`,
    LANGUAGES.filter(({ code }) => code !== language.code)
      .map((other) => `- [${wordsOf(other).label}](${homeOf(other)}${LLMS_FILE})`)
      .join('\n'),
    '',
  ].join('\n\n');
}

/** `out`（ビルドした出力）に全部を書く。Markdown は、そのページの HTML の隣に置く */
export async function writeLlms(out: string, versions: Record<Guide, string>): Promise<void> {
  await Promise.all(
    LANGUAGES.flatMap((language) => {
      const { folder } = language;
      const lists = NAMES.map((name) =>
        Bun.write(join(out, folder, name, LLMS_FILE), packageLlms(language, name, versions[name])),
      );
      const pages = NAMES.flatMap((name) =>
        GUIDES[name]
          .flatMap((section): readonly string[] => section.pages)
          .map(async (page) => {
            const file = posix.join(folder, name, fileOf(page));
            const text = await Bun.file(join(DOCS, file)).text();
            const version = versions[name];
            await Bun.write(join(out, file), pageMarkdown({ file, name, version, text }));
          }),
      );
      const root = Bun.write(join(out, folder, LLMS_FILE), rootLlms(language));
      return [root, Promise.all(lists), Promise.all(pages)];
    }),
  );
}
