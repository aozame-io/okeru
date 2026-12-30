/** npm に出す形を dist に書き出す: `mise run build:mobile` */
import { cp, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { writeConfigSchema } from '../config/schema';
import { pictureDecoders } from '../core/build/pictureDecoders';
import { bundledNotices } from '../core/build/publishedTypes';
import { writeTypes } from './types';

const OWN = import.meta.dir;
const DIST = join(OWN, 'dist');

async function bundle(config: Bun.BuildConfig): Promise<void> {
  const built = await Bun.build(config);
  if (!built.success) throw new Error('okeru-mobile was not built');
}

await rm(DIST, { recursive: true, force: true });
await bundle({
  entrypoints: ['index', 'cli', 'config'].map((name) => join(OWN, `src/${name}.ts`)),
  target: 'node',
  splitting: true,
  plugins: [pictureDecoders],
  outdir: DIST,
});
await bundle({
  entrypoints: [join(OWN, 'src/inPage.ts')],
  target: 'browser',
  minify: { whitespace: true, syntax: true },
  outdir: DIST,
});
// アプリが、どのコードよりも先に画面で動かす。ふつうの <script> なので、名前が外に漏れない形にする
await bundle({
  entrypoints: [join(OWN, 'src/page.ts')],
  target: 'browser',
  format: 'iife',
  // Android では、アプリの HTML のどれにも入るので、iframe の中でも読まれる。iPhone と同じく、一番上のページでだけ動かす
  banner: 'if(self===top)',
  minify: { whitespace: true, syntax: true },
  outdir: DIST,
});
await writeTypes(DIST);
await Bun.write(join(DIST, 'THIRD_PARTY_NOTICES.md'), await notices());
await writeConfigSchema(DIST);
await cp(join(OWN, 'native'), join(DIST, 'native'), { recursive: true });

/** gradlew とその jar は Gradle の物（Apache 2.0）で、作ったプロジェクトに入る */
async function notices(): Promise<string> {
  const gradle = `## Gradle

\`gradlew\`, \`gradlew.bat\` and \`gradle-wrapper.jar\` in \`native/android\` are the wrapper of [Gradle](https://gradle.org), under the
[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). They are in the project for Android that is made, and not in the app.
`;
  return `${await bundledNotices('@okeru/mobile')}\n${gradle}`;
}
