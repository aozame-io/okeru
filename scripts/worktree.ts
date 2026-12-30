/** ほかの commit のソースを、その commit の道具と依存で動かすための作業ツリー */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');

type Tree = {
  /** 取り出して、依存まで入れたフォルダ */
  dir: string;
  /** そのフォルダでコマンドを起こすときの環境変数 */
  env: Record<string, string | undefined>;
};

/** `run` の間だけ使える作業ツリー。終わったら（落ちても）消す */
export async function withTree(ref: string, run: (tree: Tree) => Promise<void>): Promise<void> {
  const work = await mkdtemp(join(tmpdir(), 'okeru-tree-'));
  const dir = join(work, 'tree');
  // bun は mise の shims から起こす。作業ツリーの mise.toml も読めるように（中身はこのリポジトリの commit）
  const { MISE_TRUSTED_CONFIG_PATHS: trusted } = process.env;
  const env = {
    ...process.env,
    MISE_TRUSTED_CONFIG_PATHS: trusted === undefined ? work : `${trusted}:${work}`,
  };
  try {
    await Bun.$`git worktree add --detach ${dir} ${ref}`.cwd(root).quiet();
    await Bun.$`bun install --frozen-lockfile`.cwd(dir).env(env).quiet();
    await run({ dir, env });
  } finally {
    await Bun.$`git worktree remove --force ${dir}`.cwd(root).nothrow().quiet();
    await rm(work, { recursive: true, force: true });
  }
}
