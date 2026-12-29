/** 外から来たデータの lint の決まり（scripts/lint/outsideData.ts）が、本物の `bun lint` で効くこと */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

let folder = '';
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'okeru-lint-'));
  await writeFile(
    join(folder, '.oxlintrc.json'),
    JSON.stringify({
      jsPlugins: [resolve(import.meta.dir, '../scripts/lint/outsideData.ts')],
      rules: { 'outside-data/read-with-model': 'error', 'outside-data/named-values': 'error' },
    }),
  );
});
afterAll(() => rm(folder, { recursive: true }));

async function found(code: string): Promise<string[]> {
  const file = join(folder, 'code.ts');
  await writeFile(file, code);
  const config = join(folder, '.oxlintrc.json');
  const { stdout, stderr } = await Bun.$`bun lint --no-script -c ${config} ${file}`
    .cwd(folder)
    .nothrow()
    .quiet();
  return Array.from(
    `${String(stdout)}${String(stderr)}`.matchAll(/read-with-model|named-values/gu),
    ([name]) => name,
  );
}

const cases: [string, string[]][] = [
  ['JSON.parse(text);', ['read-with-model']],
  ['await answer.json();', ['read-with-model']],
  ['(await fetch(url)).json();', ['read-with-model']],
  ['Response.json(body); JSON.stringify(body);', []],
  ["import { string } from 'valibot';", ['named-values']],
  ["import { number as n, object } from 'valibot';", ['named-values']],
  ["import { object } from 'valibot'; import { string } from './mine';", []],
];
test.each(cases)('%s', async (code, rules) => {
  expect(await found(code)).toEqual(rules);
});
