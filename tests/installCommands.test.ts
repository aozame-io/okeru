import { expect, test } from 'bun:test';
import { join } from 'node:path';

import { version } from '../package.json';
import { guideFiles, withTag } from '../scripts/installCommands';

const command = 'bun add -d @okeru/pwa';

test('プレリリースではタグを付け、正式版では外す', () => {
  expect(withTag(command, '0.2.0-alpha.5')).toBe(`${command}@alpha`);
  expect(withTag(`${command}@alpha`, '0.2.0-beta.1')).toBe(`${command}@beta`);
  expect(withTag(`a\n${command}@rc\nb`, '0.2.0')).toBe(`a\n${command}\nb`);
});

test('後ろに説明のあるタグの見本は、そのまま', () => {
  const sample = `${command}@rc      # about to become a release`;
  expect(withTag(sample, '0.2.0')).toBe(sample);
});

test('README とガイドのコマンドで、説明どおりの版が入る（直すには bun scripts/installCommands.ts）', async () => {
  const files = await guideFiles(join(import.meta.dir, '..'));
  const texts = await Promise.all(
    files.map(async (file) => ({ file, text: await Bun.file(file).text() })),
  );
  expect(texts.filter(({ text }) => text.includes(command)).length).toBeGreaterThan(5);
  expect(
    texts.filter(({ text }) => withTag(text, version) !== text).map(({ file }) => file),
  ).toEqual([]);
});
