/** Writes the package as it is published into dist: `mise run build`. */
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';

async function bundle(config: Bun.BuildConfig): Promise<Bun.BuildArtifact[]> {
  const built = await Bun.build(config);
  if (!built.success) throw new Error('okeru was not built');
  return built.outputs;
}

process.chdir(import.meta.dir);
await rm('dist', { recursive: true, force: true });
// The worker is a file of its own in every app, so it goes into finish.ts as text
async function workerWith(parts: 'more' | 'less'): Promise<string> {
  const [worker] = await bundle({
    entrypoints: ['src/worker.ts'],
    target: 'browser',
    format: 'iife',
    minify: true,
    plugins: [
      {
        name: 'parts',
        setup(build) {
          build.onResolve({ filter: /^\.\/worker\/more$/u }, () => ({
            path: resolve(`src/worker/${parts}.ts`),
          }));
        },
      },
    ],
  });
  if (worker === undefined) throw new Error('the worker was not built');
  return JSON.stringify(await worker.text());
}
await Bun.write(
  'src/workerSource.ts',
  `// Written by pack.ts from worker.ts\nexport const workerSource: string = ${await workerWith('more')};\n/** Without what only some apps turn on. */\nexport const smallWorkerSource: string = ${await workerWith('less')};\n`,
);
await bundle({ entrypoints: ['src/page.ts'], target: 'browser', outdir: 'dist' });
await bundle({
  entrypoints: ['src/finish.ts', 'src/vite.ts', 'src/nuxt.ts', 'src/sveltekit.ts', 'src/cli.ts'],
  target: 'node',
  splitting: true,
  outdir: 'dist',
});
const { cleanupSource } = await import('./src/cleanup');
await Bun.write('dist/cleanup-sw.js', cleanupSource);
// With the settings for what is published, which know nothing of Bun, so that a Bun.* in src is an error
await Bun.$`bun check --no-script -p tsconfig.build.json`;
// Only the types are taken from this build. With `dts` the JavaScript would be put together in another way
const typed = await bundle({
  entrypoints: ['src/page.ts', 'src/finish.ts', 'src/vite.ts', 'src/nuxt.ts', 'src/sveltekit.ts'],
  target: 'node',
  dts: true,
});
const types = typed.filter(({ kind }) => kind === 'declaration');
if (types.length === 0) throw new Error('the types were not built');
await Promise.all(types.map((file) => Bun.write(`dist/${file.path}`, file)));
