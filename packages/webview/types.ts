/** 型の宣言。窓が無くても作れるので、ガイドのコードの検査（packages/pwa/e2e/install.test.ts）も使う。 */
import { join } from 'node:path';

const OWN = import.meta.dir;

export async function writeTypes(folder: string): Promise<void> {
  const built = await Bun.build({
    entrypoints: ['index', 'inPage', 'test'].map((name) => join(OWN, `src/${name}.ts`)),
    target: 'node',
    dts: true,
  });
  const types = built.outputs.filter(({ kind }) => kind === 'declaration');
  if (types.length === 0) throw new Error('the types were not built');
  await Promise.all(types.map((file) => Bun.write(join(folder, file.path), file)));
}
