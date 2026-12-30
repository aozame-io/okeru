/** Writes the package as it is published into dist: `mise run build`. */
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';

import { writeConfigSchema } from '../config/schema';
import { pictureDecoders } from '../core/build/pictureDecoders';
import { bundledNotices, writePublishedTypes } from '../core/build/publishedTypes';

async function bundle(config: Bun.BuildConfig): Promise<Bun.BuildArtifact[]> {
  const built = await Bun.build(config);
  if (!built.success) throw new Error('okeru was not built');
  return built.outputs;
}

process.chdir(import.meta.dir);
await rm('dist', { recursive: true, force: true });
// The worker is a file of its own in every app, so it goes into finish.ts as text
async function workerWith(parts: 'more' | 'less', entry = 'src/worker/worker.ts'): Promise<string> {
  const [worker] = await bundle({
    entrypoints: [entry],
    // Without a build, as in development
    ...(entry.endsWith('/dev.ts') ? { define: { BUILD: '{}' } } : {}),
    target: 'browser',
    format: 'iife',
    minify: true,
    plugins: [
      {
        name: 'parts',
        setup(build) {
          build.onResolve({ filter: /^\.\/more$/u }, () => ({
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
  'src/build/workerSource.ts',
  `// Written by pack.ts from src/worker\nexport const workerSource: string = ${await workerWith('more')};\n/** Without what only some apps turn on. */\nexport const smallWorkerSource: string = ${await workerWith('less')};\n/** For the development server. */\nexport const pushWorkerSource: string = ${await workerWith('less', 'src/worker/dev.ts')};\n/** Above the worker of MSW. */\nexport const besideSource: string = ${await workerWith('less', 'src/worker/beside.ts')};\n/** For the page, where nothing else has it. */\nexport const relaySource: string = ${await workerWith('less', 'src/page/relayed.ts')};\n`,
);
await bundle({ entrypoints: ['src/page.ts'], target: 'browser', outdir: 'dist' });
// On its own, since it also runs on servers without anything of Node, such as Cloudflare Workers
await bundle({ entrypoints: ['src/hono.ts'], target: 'browser', outdir: 'dist' });
await bundle({ entrypoints: ['src/push.ts'], target: 'browser', outdir: 'dist' });
await bundle({
  entrypoints: ['finish', 'config', 'vite', 'nuxt', 'sveltekit', 'cli'].map(
    (name) => `src/${name}.ts`,
  ),
  target: 'node',
  splitting: true,
  plugins: [pictureDecoders],
  outdir: 'dist',
});
await Bun.write('dist/THIRD_PARTY_NOTICES.md', await bundledNotices('@okeru/pwa'));
await writeConfigSchema('dist');
const { cleanupSource } = await import('./src/build/cleanup');
await Bun.write('dist/cleanup-sw.js', cleanupSource);
// With the settings for what is published, which know nothing of Bun, so that a Bun.* in src is an error
await Bun.$`bun check --no-script -p tsconfig.build.json`;
const typed = ['page', 'finish', 'config', 'vite', 'nuxt', 'sveltekit', 'hono', 'push'];
await writePublishedTypes({
  entrypoints: typed.map((name) => `src/${name}.ts`),
  names: typed,
  folder: 'dist',
});
