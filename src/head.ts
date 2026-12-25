/** What a page says in its head about the app it belongs to. */

export type Tag = { tag: 'link' | 'meta'; attributes: Readonly<Record<string, string>> };

const escaped = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

/** The address of a file from a page. A relative base is counted from where the page is. */
export const addressFrom = (page: string, base: string, path: string): string =>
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

/** The links and the named values that are in a page. */
export const tagsIn = (page: string): Record<string, string>[] =>
  Array.from(page.replaceAll(/<!--.*?-->/gsu, '').matchAll(/<(?:link|meta)\b[^>]*>/giu), ([tag]) =>
    attributesOf(tag),
  );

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
  const start =
    /<head\b[^>]*>/iu.exec(page) ?? /<html\b[^>]*>/iu.exec(page) ?? /<!doctype[^>]*>/iu.exec(page);
  if (start === null) return page;
  // Browsers look for the encoding in the first 1024 bytes only, so it stays in front
  const after = /<meta\b[^>]*\bcharset\b[^>]*>/iu.exec(page) ?? start;
  const at = after.index + after[0].length;
  return page.slice(0, at) + text + page.slice(at);
}
