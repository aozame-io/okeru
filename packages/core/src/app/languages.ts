/** How each system calls a language, and the files in which an app of Apple says something in many of them. */
import { bestOf, type Localized } from '../languages';
import { inLanguage, languagesOf } from '../model/localized';

const canonical = (tag: string): Intl.Locale => new Intl.Locale(tag);

/** The name of a folder: Apple goes by how Chinese is written, and by the place only for Hong Kong and Macao. */
export function forApple(tag: string): string {
  const { language, script, region } = canonical(tag);
  if (language !== 'zh' || region === 'HK' || region === 'MO')
    return [language, script, region].filter((part) => part !== undefined).join('-');
  return `zh-${canonical(tag).maximize().script ?? 'Hans'}`;
}
/** What the folders for one language are called in `res`. */
export function forAndroid(tag: string): string {
  const { language, script, region } = canonical(tag);
  return ['values-b', language, script, region].filter((part) => part !== undefined).join('+');
}
/** Linux goes by the place, so what is for all who write Chinese in one way is there more than once. */
export function forLinux(tag: string): string[] {
  const { language, script, region } = canonical(tag);
  if (region !== undefined) return [`${language}_${region}`];
  if (language !== 'zh') return [language];
  return script === 'Hant' ? ['zh_TW', 'zh_HK'] : ['zh_CN', 'zh_SG'];
}

/** What is in `Info.plist` or a menu, by its key there. */
type Texts = Readonly<Record<string, Localized>>;
const quoted = (text: string): string =>
  `"${text
    .replaceAll('\\', String.raw`\\`)
    .replaceAll('"', String.raw`\"`)
    .replaceAll('\n', String.raw`\n`)}"`;
/** What is in one file of a language. */
export const stringsIn = (texts: Texts, language: string): string =>
  Object.entries(texts)
    .map(([key, text]) => `${quoted(key)} = ${quoted(inLanguage(text, language))};\n`)
    .join('');

/**
 * A file such as `InfoPlist.strings` for each language, by its path. There is none where the app says everything in one language.
 * `lang`: that of the manifest. `region`: the language that Apple takes for whoever speaks none of the others.
 */
export function appleStrings(
  files: Readonly<Record<string, Texts>>,
  lang: string | undefined,
): { region: string; strings: ReadonlyMap<string, string> } {
  const said = languagesOf(...Object.values(files).flatMap((texts) => Object.values(texts)));
  const usual = bestOf(said, 'en') ?? lang ?? said[0] ?? 'en';
  const own = bestOf(said, usual) ?? usual;
  const all = said.length === 0 || said.includes(own) ? said : [own, ...said];
  const strings = all.flatMap((tag) =>
    Object.entries(files)
      .filter(([, texts]) => Object.keys(texts).length > 0)
      .map(([file, texts]) => [`${forApple(tag)}.lproj/${file}`, stringsIn(texts, tag)] as const),
  );
  return { region: forApple(own), strings: new Map(strings) };
}
/** `base` for whoever speaks none of the languages of `others`. `lang`: that of `base`. */
export const withBase = (
  base: string,
  others: Readonly<Record<string, string>>,
  lang = 'en',
): Localized => (Object.keys(others).length === 0 ? base : { [lang]: base, ...others });
