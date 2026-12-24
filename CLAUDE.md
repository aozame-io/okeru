# CLAUDE.md

- 作業はすべて `mise run <タスク>`（一覧は `mise tasks`）。クローン直後は `mise install`。コミットの前に `mise run check`、サービスワーカーか画面側を変えたら `mise run test:e2e` と `mise run test:apps` も通す。git フックを飛ばさない。
- スクリプトはシェルではなく Bun の TypeScript で書く（例外は `scripts/hook-env.sh` と `.claude/hooks/session-start.sh`）。
- `config/oxlint.json` と `config/oxfmt.json` は soroe と共通の決まり。このリポジトリだけのことは `.oxlintrc.json` と `oxfmt.config.ts` に書く。
- 実行時の依存は足さない。`src/page.ts` と `src/worker.ts` はブラウザで動くので、`node:*` と `Bun.*` を使わない。`src/finish.ts` は Node でも動かすので `Bun.*` を使わない。
- `src/workerSource.ts` は `src/worker.ts` から `mise run build` が書き出す。手で直さない。
- 「対応した」と書くのは、`e2e/apps` に本物のアプリを置き、`mise run test:apps` で動いたものだけ。
- npm への公開と版上げは、人に頼まれない限りしない。
