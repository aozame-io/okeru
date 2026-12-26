/** Writes the package as it is published into dist: `mise run build`. */
import { rm } from 'node:fs/promises';

async function bundle(config: Bun.BuildConfig): Promise<Bun.BuildArtifact[]> {
  const built = await Bun.build(config);
  if (!built.success) throw new Error('okeru was not built');
  return built.outputs;
}

await rm('dist', { recursive: true, force: true });
// The worker is a file of its own in every app, so it goes into finish.ts as text
const [worker] = await bundle({
  entrypoints: ['src/worker.ts'],
  target: 'browser',
  format: 'iife',
  minify: true,
});
if (worker === undefined) throw new Error('the worker was not built');
await Bun.write(
  'src/workerSource.ts',
  `// Written by scripts/pack.ts from worker.ts\nexport const workerSource: string = ${JSON.stringify(await worker.text())};\n`,
);
await bundle({ entrypoints: ['src/page.ts'], target: 'browser', outdir: 'dist' });
await bundle({
  entrypoints: ['src/finish.ts', 'src/vite.ts', 'src/nuxt.ts', 'src/sveltekit.ts', 'src/cli.ts'],
  target: 'node',
  splitting: true,
  outdir: 'dist',
});
const { cleanupSource } = await import('../src/cleanup');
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
