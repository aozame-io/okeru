/** Writes the types that are published. Those of every file are made, and only what the entries lead to is for others. */
import { join, posix } from 'node:path';

type Wanted = {
  entrypoints: readonly string[];
  /** What the entries are called, without an ending. */
  names: readonly string[];
  folder: string;
  /** Whether the types may need this other package. Whoever installs this one may not have it. */
  mayNeed?: (name: string) => boolean;
};

export async function writePublishedTypes({
  entrypoints,
  names,
  folder,
  mayNeed = () => false,
}: Wanted): Promise<void> {
  // Only the types are taken from this build. With `dts` the JavaScript would be put together in another way
  const built = await Bun.build({ entrypoints: [...entrypoints], target: 'node', dts: true });
  if (!built.success) throw new Error('the types were not built');
  const types = new Map(
    built.outputs
      .filter(({ kind }) => kind === 'declaration')
      .map((file) => [posix.join('.', file.path.replaceAll('\\', '/')), file] as const),
  );
  const published = new Set<string>();
  const publish = async (path: string): Promise<void> => {
    if (published.has(path)) return;
    published.add(path);
    const file = types.get(path);
    if (file === undefined) throw new Error(`there are no types in ${path}`);
    const text = await file.text();
    await Bun.write(join(folder, path), text);
    const leads = Array.from(
      text.matchAll(/(?:from |import\()['"]([^'"]+)['"]/gu),
      ([, to = '']) => to,
    );
    const outside = leads.find((to) => !to.startsWith('.') && !mayNeed(to));
    if (outside !== undefined) throw new Error(`the types in ${path} need ${outside}`);
    await Promise.all(
      leads
        .filter((to) => to.startsWith('.'))
        .map((to) => publish(posix.join(posix.dirname(path), to.replace(/\.js$/u, '.d.ts')))),
    );
  };
  await Promise.all(names.map((name) => publish(`${name}.d.ts`)));
}

const licenceIn = (path: string, module: string): Promise<string> =>
  Bun.file(new URL(path, import.meta.resolve(module))).text();
const ownLicence = (name: string): Promise<string> =>
  Bun.file(join(import.meta.dir, `licenses/${name}.txt`)).text();
/** All of these ask that their licences go with what is made of them, and all are bundled into what runs while building. */
export async function bundledNotices(name: string): Promise<string> {
  const parts: [string, string][] = [
    ['Valibot', await licenceIn('LICENSE.md', 'valibot/package.json')],
    ['smol-toml', await licenceIn('LICENSE', 'smol-toml/package.json')],
    ['omggif', await licenceIn('README', 'omggif/package.json')],
    ['jSquash (Apache License 2.0)', await licenceIn('LICENSE', '@jsquash/webp/package.json')],
    ['libwebp', await licenceIn('codec/LICENSE.codec.md', '@jsquash/webp/package.json')],
    ['MozJPEG', await licenceIn('codec/LICENSE.codec.md', '@jsquash/jpeg/package.json')],
    ['libavif', await ownLicence('libavif')],
    ['libaom', await ownLicence('libaom')],
    ['tiny-skia', await ownLicence('tiny-skia')],
  ];
  return `# Third-party notices

${name} has parts of [Valibot](https://valibot.dev) and [smol-toml](https://github.com/squirrelchat/smol-toml) in it. The pictures for the icons are read with [resvg](https://github.com/linebender/resvg) and [tiny-skia](https://github.com/linebender/tiny-skia), [jSquash](https://github.com/jamsinclair/jSquash) (libwebp, MozJPEG, libavif and libaom) and [omggif](https://github.com/deanm/omggif). They run while the app is built, and none of them goes to the browser.

resvg-wasm is under the [Mozilla Public License 2.0](https://www.mozilla.org/MPL/2.0/) and was not changed. Its source: <https://github.com/yisibl/resvg-js/tree/v2.6.2>. This software is based in part on the work of the Independent JPEG Group.

${parts.map(([part, text]) => `## ${part}\n\n${text.trim()}\n`).join('\n')}`;
}
