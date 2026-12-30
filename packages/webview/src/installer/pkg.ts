/** An installer for a Mac that asks: for whom the app is, and whether one agrees to its terms. */
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

import { forApple, stringsIn, withBase } from '../../../core/src/app/languages';
import { inLanguage, languagesOf, usualOf } from '../../../core/src/model/localized';
import { escaped } from '../../../core/src/plist';
import type { Installer } from '../model/about';
import { run } from '../run';

const PART = 'app.pkg';

const nameOf = ({ name, names = {}, lang }: Installer['about']): ReturnType<typeof withBase> =>
  withBase(name, names, lang);
/** What is said in each language, by the folders of a Mac for them. One without a language lies beside those. */
export async function textsOf({
  about,
  license,
  welcome,
}: Installer): Promise<ReadonlyMap<string, string>> {
  const name = nameOf(about);
  const parts = [
    ...(license === undefined ? [] : [['license.txt', license] as const]),
    ...(welcome === undefined ? [] : [['welcome.txt', welcome] as const]),
  ];
  const said = languagesOf(name, ...parts.map(([, text]) => text));
  // The Mac takes the English ones for whoever speaks none of the others
  const all = said.length === 0 ? [undefined] : [...new Set(['en', ...said])];
  const files = all.flatMap((language) => {
    const inside = language === undefined ? '' : `${forApple(language)}.lproj/`;
    return parts.map(async ([file, text]) => {
      const one = language === undefined ? usualOf(text) : inLanguage(text, language);
      return [
        `${inside}${file}`,
        file === 'license.txt' ? await readFile(one, 'utf8') : one,
      ] as const;
    });
  });
  const names = all.flatMap((language) =>
    language === undefined
      ? []
      : [
          [
            `${forApple(language)}.lproj/Localizable.strings`,
            stringsIn({ [usualOf(name)]: name }, language),
          ] as const,
        ],
  );
  return new Map([...(await Promise.all(files)), ...names]);
}

export function distributionFor({ about, license, welcome, picture }: Installer): string {
  const { id, version } = about;
  // The Mac looks for it in `Localizable.strings`
  const name = usualOf(nameOf(about));
  // `hostArchitectures`: a Mac with Intel then says so, instead of installing what does not open there
  return `<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
<title>${escaped(name)}</title>
${welcome === undefined ? '' : '<welcome file="welcome.txt" mime-type="text/plain"/>'}
${license === undefined ? '' : '<license file="license.txt" mime-type="text/plain"/>'}
${picture === undefined ? '' : '<background file="picture.png" mime-type="image/png" alignment="bottomleft" scaling="proportional"/>'}
<domains enable_anywhere="false" enable_currentUserHome="true" enable_localSystem="true"/>
<options customize="never" require-scripts="false" hostArchitectures="arm64"/>
<choices-outline><line choice="app"/></choices-outline>
<choice id="app" title="${escaped(name)}"><pkg-ref id="${id}"/></choice>
<pkg-ref id="${id}" version="${escaped(version)}">${PART}</pkg-ref>
<pkg-ref id="${id}"><must-close><app id="${id}"/></must-close></pkg-ref>
</installer-gui-script>
`;
}

/** `signing`: what `productbuild` is told to sign it with. */
export async function makePkg(
  installer: Installer,
  app: string,
  signing: readonly string[] = [],
): Promise<string> {
  const { about, picture, outdir } = installer;
  const { id, program, version } = about;
  const folder = await mkdtemp(join(tmpdir(), 'okeru-pkg-'));
  try {
    const [root, texts] = [join(folder, 'root'), join(folder, 'texts')];
    await Promise.all([mkdir(root), mkdir(texts)]);
    await run('ditto', app, join(root, basename(app)));
    if (picture !== undefined) await copyFile(picture, join(texts, 'picture.png'));
    await Promise.all(
      [...(await textsOf(installer))].map(async ([path, text]) => {
        await mkdir(dirname(join(texts, path)), { recursive: true });
        await writeFile(join(texts, path), text);
      }),
    );

    // Otherwise the system puts the app over one that it finds somewhere else, such as the one that was just made
    const parts = join(folder, 'parts.plist');
    await run('pkgbuild', '--analyze', '--root', root, parts);
    await run('plutil', '-replace', '0.BundleIsRelocatable', '-bool', 'NO', parts);
    const named = ['--identifier', id, '--version', version];
    const place = ['--install-location', '/Applications'];
    const from = ['--root', root, '--component-plist', parts];
    await run('pkgbuild', ...from, ...named, ...place, join(folder, PART));

    const distribution = join(folder, 'distribution.xml');
    await writeFile(distribution, distributionFor(installer));
    const path = join(outdir, `${program}-${version}.pkg`);
    const made = ['--distribution', distribution, '--package-path', folder, '--resources', texts];
    await run('productbuild', ...made, ...signing, path);
    return path;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
