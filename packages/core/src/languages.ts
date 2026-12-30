/**
 * Which text goes to whom. It runs while the app is built and in the page. The window chooses in the same way
 * (`packages/webview/host/src/app/languages.rs`), and `packages/webview/tests/languages.json` has what both have to say.
 */

/** A text, or one for each language, such as `{ en: 'Notes', ja: 'メモ' }`. */
export type Localized = string | Readonly<Record<string, string>>;
/** Why the app uses something. `true`: nobody is asked about it, so there is nothing to say. */
export type Why = true | Localized;

/** The language and how it is written: Chinese as in Taiwan is not read as easily where it is written as in China. */
function formOf(tag: string): { language: string; form: string } {
  try {
    const { language, script = '' } = new Intl.Locale(tag).maximize();
    return { language, form: `${language}-${script}` };
  } catch {
    // A page may say `ja_JP`, or anything else
    const [language = ''] = tag.toLowerCase().split(/[-_]/u);
    return { language, form: language };
  }
}

/** The one of `tags` that a person with the language `wanted` reads best. `undefined`: they are all of other languages. */
export function bestOf(tags: readonly string[], wanted: string): string | undefined {
  const named = (name: string): string | undefined =>
    tags.find((tag) => tag.toLowerCase() === name.toLowerCase());
  const { language, form } = formOf(wanted);
  return (
    named(wanted) ??
    named(language) ??
    tags.find((tag) => formOf(tag).form === form) ??
    tags.find((tag) => formOf(tag).language === language)
  );
}

/** What whoever makes the app has written goes before what okeru says, and English is for all others. */
export function textFor(
  given: Localized | undefined,
  own: Readonly<Record<string, string>>,
  wanted: string,
): string {
  if (typeof given === 'string') return given;
  const written = new Set(Object.keys(given ?? {}).map((tag) => formOf(tag).form));
  const rest = Object.entries(own).filter(([tag]) => !written.has(formOf(tag).form));
  const all: Readonly<Record<string, string>> = { ...given, ...Object.fromEntries(rest) };
  const tags = Object.keys(all);
  return all[bestOf(tags, wanted) ?? bestOf(tags, 'en') ?? ''] ?? '';
}
