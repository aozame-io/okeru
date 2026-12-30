/**
 * README とガイドに書いてある、パッケージを入れるコマンド。いまの説明どおりの版が入るように、プレリリースのあいだは
 * dist-tag（@alpha など）を付ける。付けないと、npm は前の正式版を入れ、ガイドの手順が途中で止まる。
 * 版を上げるとき（scripts/release.ts）に書き直し、tests/installCommands.test.ts が合っているかを見る。
 */
import { join } from 'node:path';

import { version as current } from '../package.json';
import { distTag } from './releaseVersion';

/** 行にコマンドだけがあるもの。後ろに説明の付いた、タグの見本（docs/pwa/install.md）は入れない */
const COMMAND = /^(bun add -d @okeru\/[a-z]+)(?:@[a-z]+)?$/gmu;

/** この版の説明に合うコマンドに書き直した文 */
export function withTag(text: string, version: string): string {
  const tag = distTag(version);
  return text.replaceAll(COMMAND, (_, command: string) =>
    tag === 'latest' ? command : `${command}@${tag}`,
  );
}

/** 入れるコマンドを書いてよいファイル */
export async function guideFiles(root: string): Promise<string[]> {
  const found = await Promise.all(
    ['README.md', 'packages/*/README.md', 'docs/**/*.md'].map((pattern) =>
      Array.fromAsync(new Bun.Glob(pattern).scan({ cwd: root })),
    ),
  );
  return found.flat().map((file) => join(root, file));
}

/** README とガイドの、入れるコマンドのタグを、この版に合わせる */
export async function tagCommands(root: string, version: string): Promise<void> {
  const files = await guideFiles(root);
  await Promise.all(
    files.map(async (file) => {
      const text = await Bun.file(file).text();
      const right = withTag(text, version);
      if (right !== text) await Bun.write(file, right);
    }),
  );
}

if (import.meta.main) await tagCommands('.', current);
