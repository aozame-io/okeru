/** What people read in the installer for Windows, as NSIS wants it: each text once for each language. */
import { withBase } from '../../../core/src/app/languages';
import { textFor } from '../../../core/src/languages';
import { inLanguage, languagesOf } from '../../../core/src/model/localized';
import { tell } from '../model/options';
import type { Script } from './setup';
import { languagesFor, OWN } from './texts';

export const quoted = (text: string): string =>
  `"${text
    .replaceAll('$', '$$$$')
    .replaceAll('"', String.raw`$\"`)
    .replaceAll(/\s+/gu, ' ')}"`;
/** Lines of a text that is shown. */
const paragraphs = (text: string): string =>
  `"${text
    .trim()
    .split(/\r?\n/u)
    .map((line) => quoted(line).slice(1, -1))
    .join(String.raw`$\r$\n`)}"`;

/** There one `&` underlines the next letter. */
const shown = (text: string): string => quoted(text.replaceAll('&', '&&'));
/** These are only there where one can choose, and NSIS tells of a text that is nowhere. */
const OF_CHOICES = new Set(['forWhom', 'forWhomMore', 'onlyMe', 'everyone']);

/** The texts of the app and of okeru, once for each language. */
export function textsFor({
  about,
  welcome,
  license,
  choices,
}: Pick<Script, 'about' | 'welcome' | 'license' | 'choices'>): {
  languages: string[];
  texts: string[];
} {
  const { names = {}, lang, fileMenu, installerTexts = {} } = about;
  const name = withBase(about.name, names, lang);
  const said = languagesOf(
    ...[name, welcome, license, ...Object.values(installerTexts)].filter(
      (one) => one !== undefined,
    ),
    ...fileMenu.map((entry) => entry.name),
  );
  const { known, unknown } = languagesFor(said);
  if (unknown.length > 0)
    tell(
      `the installer for Windows has no ${unknown.join(', ')}, and is in English for whoever speaks it`,
    );
  const own = Object.entries(OWN).filter(([id]) => choices || !OF_CHOICES.has(id));
  const texts = [...known].flatMap(([called, language]) => {
    const put = (id: string, text: string): string =>
      `LangString ${id} \${LANG_${called.toUpperCase()}} ${text}`;
    const mine = inLanguage(name, language);
    return [
      [put('appName', quoted(mine)), put('nameInWindow', shown(mine))],
      put('link', quoted(`${mine.replaceAll(/[\\/:*?"<>|]/gu, '-')}.lnk`)),
      welcome === undefined ? [] : put('welcome', paragraphs(inLanguage(welcome, language))),
      license === undefined ? [] : `License${put('terms', quoted(inLanguage(license, language)))}`,
      fileMenu.map((entry, at) =>
        put(`menu${String(at)}`, shown(inLanguage(entry.name, language))),
      ),
      own.map(([id, all]) => {
        const given = Object.entries(installerTexts).find(([which]) => which === id)?.[1];
        return put(id, quoted(textFor(given, all, language)));
      }),
    ].flat();
  });
  return {
    languages: [...known.keys()].map((called) => `!insertmacro MUI_LANGUAGE ${called}`),
    texts,
  };
}
