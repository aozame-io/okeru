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
await Bun.$`bunx tsc -p tsconfig.build.json`;
// Node's way of finding modules (nodenext) needs the ending. Without it every option silently becomes `any`
// oxlint-disable-next-line no-restricted-syntax -- the names come one at a time
for await (const name of new Bun.Glob('**/*.d.ts').scan('dist')) {
  const file = Bun.file(`dist/${name}`);
  const text = await file.text();
  await file.write(text.replaceAll(/(from |import\()(['"])(\.\.?\/[^'"]+)\2/gu, '$1$2$3.js$2'));
}
