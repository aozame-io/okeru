/** What people read of a package for the Store, in each language of the app. */
import { withBase } from '../../../core/src/app/languages';
import { langIn } from '../../../core/src/app/manifestIn';
import { inLanguage, languagesOf } from '../../../core/src/model/localized';
import { escaped } from '../../../core/src/plist';
import type { About } from '../model/about';

export const attribute = (value: string): string =>
  escaped(value.replaceAll(/\s+/gu, ' ')).replaceAll('"', '&quot;');
/** The name, or where it is said in each language (`textsFor`). */
export const shownOf = ({ name, names }: About): string =>
  names === undefined ? attribute(name.slice(0, 256)) : 'ms-resource:name';

/** Those of the package where its maker does not say them. `page`: the folder. */
export async function languagesFor(
  { name, names = {}, lang }: About,
  page: string,
): Promise<readonly string[]> {
  const said = languagesOf(withBase(name, names, lang));
  if (said.length === 0) return [(await langIn(page)) ?? 'en-us'];
  // Windows takes the first one for all others
  return said.toSorted((a, b) => Number(b === 'en') - Number(a === 'en'));
}
/** The name in each language, as Windows wants it, by the paths in the package. */
export function textsFor(
  { name, names, lang }: About,
  languages: readonly string[],
): ReadonlyMap<string, string> {
  if (names === undefined) return new Map();
  const text = withBase(name, names, lang);
  return new Map(
    languages.map((language) => [
      `Strings/${language}/Resources.resw`,
      `<?xml version="1.0" encoding="utf-8"?>
<root><resheader name="resmimetype"><value>text/microsoft-resx</value></resheader><resheader name="version"><value>2.0</value></resheader><resheader name="reader"><value>System.Resources.ResXResourceReader, System.Windows.Forms</value></resheader><resheader name="writer"><value>System.Resources.ResXResourceWriter, System.Windows.Forms</value></resheader><data name="name" xml:space="preserve"><value>${escaped(inLanguage(text, language).slice(0, 256))}</value></data></root>
`,
    ]),
  );
}

/** Only the pictures and the texts: a folder of the page may be called like a language, and is then left out for all others. */
export const INDEX = (
  language: string,
  hasTexts: boolean,
): string => `<?xml version="1.0" encoding="utf-8"?>
<resources targetOsVersion="10.0.0" majorVersion="1">${['Assets', ...(hasTexts ? ['Strings'] : [])]
  .map(
    (folder) => `<index root="\\" startIndexAt="\\${folder}">
<default><qualifier name="Language" value="${language}"/><qualifier name="Contrast" value="standard"/><qualifier name="Scale" value="200"/><qualifier name="HomeRegion" value="001"/><qualifier name="TargetSize" value="256"/><qualifier name="LayoutDirection" value="LTR"/><qualifier name="DXFeatureLevel" value="DX9"/><qualifier name="Configuration" value=""/><qualifier name="AlternateForm" value=""/></default>
<indexer-config type="folder" foldernameAsQualifier="true" filenameAsQualifier="true" qualifierDelimiter="."/>
${folder === 'Strings' ? '<indexer-config type="resw" convertDotsToSlashes="true" initialPath=""/>\n' : ''}</index>`,
  )
  .join('')}</resources>
`;
