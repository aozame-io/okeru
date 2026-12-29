/** What a page says in its head about the app it belongs to. */
import type { Base, FilePath } from './model/names';

export type Tag = { tag: 'link' | 'meta'; attributes: Readonly<Record<string, string>> };

const escaped = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

/** The address of a file from a page. A relative base is counted from where the page is. */
export const addressFrom = (page: FilePath, base: Base, path: FilePath): string =>
  /^(?:\/|[a-z]+:)/iu.test(base)
    ? base + path
    : page.replaceAll(/[^/]+\//gu, '../').replace(/[^/]+$/u, path);

/** What says that two tags are for the same thing: a page keeps what it already has. */
export const kindOf = ({ rel, name }: Readonly<Record<string, unknown>>): string =>
  String(rel ?? name)
    .toLowerCase()
    .replace(/^shortcut icon$/u, 'icon');

function attributesOf(tag: string): Record<string, string> {
  const found = tag.matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gu);
  return Object.fromEntries(
    Array.from(found, ([, name = '', ...values]) => [name.toLowerCase(), values.join('')]),
  );
}

/** A page without its comments. As in browsers, one that is not closed goes on to the end, and `<!-->` is whole. */
function withoutComments(page: string): string {
  let text = '';
  let from = 0;
  // oxlint-disable-next-line no-restricted-syntax -- each search starts where the last comment ended
  for (;;) {
    const start = page.indexOf('<!--', from);
    if (start === -1) return text + page.slice(from);
    text += page.slice(from, start);
    const end = page.indexOf('-->', start + 2);
    if (end === -1) return text;
    from = end + 3;
  }
}

/** Finds opening tags. Reads the page once: one expression for a whole tag gets slow on many that are not closed. */
function* opened(page: string, names: string): Generator<{ text: string; end: number }> {
  const starts = new RegExp(`<(?:${names})\\b`, 'giu');
  // oxlint-disable-next-line no-restricted-syntax -- the next search starts where the last tag ended
  for (let found = starts.exec(page); found !== null; found = starts.exec(page)) {
    const end = page.indexOf('>', found.index) + 1;
    if (end === 0) return;
    yield { text: page.slice(found.index, end), end };
    starts.lastIndex = end;
  }
}

/** The links and the named values that are in a page. */
export const tagsIn = (page: string): Record<string, string>[] =>
  Array.from(opened(withoutComments(page), 'link|meta'), ({ text }) => attributesOf(text));

/** Puts in the tags the page does not have yet, and what comes after them. */
export function withTags(page: string, tags: readonly Tag[], more = ''): string {
  const there = new Set(tagsIn(page).map((attributes) => kindOf(attributes)));
  const missing = tags
    .filter(({ attributes }) => !there.has(kindOf(attributes)))
    .map(({ tag, attributes }) => {
      const all = Object.entries(attributes).map(([name, value]) => ` ${name}="${escaped(value)}"`);
      return `<${tag}${all.join('')}>`;
    })
    .join('');
  const text = missing + more;
  if (text === '') return page;
  if (/<\/head>/iu.test(page)) return page.replace(/<\/head>/iu, (end) => text + end);
  // Both tags of the head may be left out, and some that make pages smaller do so
  const [start] = ['head', 'html', '!doctype'].flatMap((name) =>
    [...opened(page, name)].slice(0, 1),
  );
  if (start === undefined) return page;
  // Browsers look for the encoding in the first 1024 bytes only, so it stays in front
  const encoding = [...opened(page, 'meta')].find((tag) => /\bcharset\b/iu.test(tag.text));
  const { end } = encoding ?? start;
  return page.slice(0, end) + text + page.slice(end);
}
