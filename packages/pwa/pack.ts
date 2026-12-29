/** Writes the package as it is published into dist: `mise run build`. */
import { rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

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
// Valibot is bundled into what runs while building, and its licence asks to go with it
const licence = await Bun.file(
  new URL('LICENSE.md', import.meta.resolve('valibot/package.json')),
).text();
await Bun.write(
  'dist/THIRD_PARTY_NOTICES.md',
  `# Third-party notices\n\n@okeru/pwa has parts of [Valibot](https://valibot.dev) in it. They run while the app is built, and none of them goes to the browser.\n\n${licence}`,
);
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
// Those of every file come. Only what the entries lead to is published: the rest is of the inside, and names Valibot
const types = new Map(
  typed
    .filter(({ kind }) => kind === 'declaration')
    .map((file) => [join('.', file.path), file] as const),
);
const published = new Set<string>();
async function publish(path: string): Promise<void> {
  if (published.has(path)) return;
  published.add(path);
  const file = types.get(path);
  if (file === undefined) throw new Error(`there are no types in ${path}`);
  const text = await file.text();
  await Bun.write(join('dist', path), text);
  const leads = Array.from(text.matchAll(/(?:from |import\()'([^']+)'/gu), ([, to = '']) => to);
  const outside = leads.find((to) => !to.startsWith('.'));
  if (outside !== undefined) throw new Error(`the types in ${path} need ${outside}`);
  await Promise.all(leads.map((to) => publish(join(dirname(path), to.replace(/\.js$/u, '.d.ts')))));
}
await Promise.all(
  ['page', 'finish', 'vite', 'nuxt', 'sveltekit'].map((name) => publish(`${name}.d.ts`)),
);
