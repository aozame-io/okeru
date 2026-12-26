# CLAUDE.md

- 作業はすべて `mise run <タスク>`（一覧は `mise tasks`）。クローン直後は `mise install`。コミットの前に `mise run check`、サービスワーカーか画面側を変えたら `mise run test:e2e` と `mise run test:apps` も通す。git フックを飛ばさない。
- スクリプトはシェルではなく Bun の TypeScript で書く（例外は `.claude/hooks/session-start.sh`）。
- lint・整形・型などの決まりは `@aozame/dev-tools`（aozame-io のリポジトリで共通）。このリポジトリだけのことは、それを読む `.oxlintrc.json` や `oxfmt.config.ts` に書く。
- ループの文（`for`・`while` など）は使わず、`map`・`filter`・`find` などで書く。要るときは直前の行に `// oxlint-disable-next-line no-restricted-syntax -- 理由` と書く。
- `node`・`@types/node`・`typescript` を依存に入れない（あおきさんの決定、2026-12-25）。型の検査は `bun check`、型の宣言は `Bun.build` の `dts`。例外は `e2e/apps`（使う人のアプリの代わり）と、`svelte-check`・`vue-tsc` が要る `examples/memo`・`examples/timer`。mise の Node は、使う人の手元と同じ動きを試すためと、npm への公開のため。
- 実行時の依存は足さない。`src/page.ts` と `src/worker.ts` はブラウザで動くので、`node:*` と `Bun.*` を使わない。`src/finish.ts` は Node でも動かすので `Bun.*` を使わない。
- `src/workerSource.ts` は `src/worker.ts` から `mise run build` が書き出す。手で直さない。
- 「対応した」と書くのは、`e2e/apps` に本物のアプリを置き、`mise run test:apps` で動いたものだけ。
- 版を上げた PR を main に入れると、npm に公開される（`docs/RELEASE.md`）。版は `mise run release:version -- <alpha|beta|rc|patch>` で上げる。
- プレリリース（`-alpha.N`・`-beta.N`・`-rc.N`）に上げる PR は、Claude がマージしてよい（あおきさんの決定）。
- 正式版（`x.y.z`）に上げる PR は、Claude がマージせず、「リリースの承認」もしない。`PUBLIC_RELEASE` を `true` にするのも、人に頼まれない限りしない。
