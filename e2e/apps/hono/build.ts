import { cp } from 'node:fs/promises';
const jsx = { runtime: 'automatic', importSource: 'hono/jsx' } as const;
const r = await Bun.build({
  entrypoints: ['index.html'],
  outdir: 'dist',
  splitting: true,
  minify: true,
  jsx,
});
if (!r.success) throw r.logs;
await cp('public', 'dist', { recursive: true });
