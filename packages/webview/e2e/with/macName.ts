/** What a Mac calls the app for somebody who speaks Japanese, as the system itself reads it. For fileMenu.ts. */
export async function nameInJapanese(app: string): Promise<string> {
  const script = `ObjC.import('Foundation');
const file = $.NSBundle.bundleWithPath('${app}').URLForResourceWithExtensionSubdirectoryLocalization('InfoPlist', 'strings', $(), 'ja');
$.NSDictionary.dictionaryWithContentsOfURL(file).objectForKey('CFBundleDisplayName').js`;
  const said = await Bun.$`osascript -l JavaScript -e ${script}`.text();
  return said.trim();
}
