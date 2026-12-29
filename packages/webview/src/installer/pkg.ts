/** An installer for a Mac that asks: for whom the app is, and whether one agrees to its terms. */
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { escaped } from '../macApp';
import type { Installer } from '../model/about';
import { run } from '../run';

const PART = 'app.pkg';

export function distributionFor({ about, license, welcome, picture }: Installer): string {
  const { id, name, version, mac } = about;
  // The system then says so on the other kind, instead of installing what does not open there
  const cpus = { arm64: 'arm64', x64: 'x86_64', both: 'arm64,x86_64' }[mac ?? 'both'];
  return `<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
<title>${escaped(name)}</title>
${welcome === undefined ? '' : '<welcome file="welcome.txt" mime-type="text/plain"/>'}
${license === undefined ? '' : '<license file="license.txt" mime-type="text/plain"/>'}
${picture === undefined ? '' : '<background file="picture.png" mime-type="image/png" alignment="bottomleft" scaling="proportional"/>'}
<domains enable_anywhere="false" enable_currentUserHome="true" enable_localSystem="true"/>
<options customize="never" require-scripts="false" hostArchitectures="${cpus}"/>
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
  const { about, license, welcome, picture, outdir } = installer;
  const { id, program, version } = about;
  const folder = await mkdtemp(join(tmpdir(), 'okeru-pkg-'));
  try {
    const [root, texts] = [join(folder, 'root'), join(folder, 'texts')];
    await Promise.all([mkdir(root), mkdir(texts)]);
    await run('ditto', app, join(root, basename(app)));
    if (license !== undefined) await copyFile(license, join(texts, 'license.txt'));
    if (picture !== undefined) await copyFile(picture, join(texts, 'picture.png'));
    if (welcome !== undefined) await writeFile(join(texts, 'welcome.txt'), welcome);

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
