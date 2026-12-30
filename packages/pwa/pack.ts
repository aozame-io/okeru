/** Writes the package as it is published into dist: `mise run build`. */
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';

import { writeConfigSchema } from './configSchema';
import { bundledNotices, writePublishedTypes } from './publishedTypes';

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
// On its own, since it also runs on servers without anything of Node, such as Cloudflare Workers
await bundle({ entrypoints: ['src/hono.ts'], target: 'browser', outdir: 'dist' });
await bundle({
  entrypoints: ['finish', 'config', 'vite', 'nuxt', 'sveltekit', 'cli'].map(
    (name) => `src/${name}.ts`,
  ),
  target: 'node',
  splitting: true,
  outdir: 'dist',
});
await Bun.write('dist/THIRD_PARTY_NOTICES.md', await bundledNotices('@okeru/pwa'));
await writeConfigSchema('dist');
const { cleanupSource } = await import('./src/cleanup');
await Bun.write('dist/cleanup-sw.js', cleanupSource);
// With the settings for what is published, which know nothing of Bun, so that a Bun.* in src is an error
await Bun.$`bun check --no-script -p tsconfig.build.json`;
const typed = ['page', 'finish', 'config', 'vite', 'nuxt', 'sveltekit', 'hono'];
await writePublishedTypes({
  entrypoints: typed.map((name) => `src/${name}.ts`),
  names: typed,
  folder: 'dist',
});
