# CLAUDE.md

- 作業はすべて `mise run <タスク>`（一覧は `mise tasks`）。クローン直後は `mise install`。コミットの前に `mise run check`、サービスワーカーか画面側を変えたら `mise run test:e2e` と `mise run test:apps` も通す。git フックを飛ばさない。
- スクリプトはシェルではなく Bun の TypeScript で書く（例外は `.claude/hooks/session-start.sh`）。
- lint・整形・型などの決まりは `@aozame/dev-tools`（aozame-io のリポジトリで共通）。このリポジトリだけのことは、それを読む `.oxlintrc.json` や `oxfmt.config.ts` に書く。
- ループの文（`for`・`while` など）は使わず、`map`・`filter`・`find` などで書く。要るときは直前の行に `// oxlint-disable-next-line no-restricted-syntax -- 理由` と書く。
- Node と `typescript` を使わない。依存にも、mise にも、試験にも入れない（あおきさんの決定、2026-12-26）。型の検査は `bun check`、型の宣言は `Bun.build` の `dts`、コマンドは `bunx --bun`。例外は、npm への公開（`release.yml` の `publish` だけ。`npm publish` でないと来歴の証明が付かない）。`mise run lint:conventions` が見る。
- 外から来るデータ（設定・manifest・ほかの道具のファイル・取ってきた中身）は、入ってくる所で確かめ、文字列と数にはブランドと最小・最大を付ける。ビルドのときに動く所は Valibot（`packages/pwa/src/model/`）、ブラウザで動く所は軽さのために手書き。決まりは `docs/DATA.md`（読むのは `packages/pwa/src/shape.ts` を通す）。
- 使う人の手元では Node でも動くので、`package.json` の `engines` と対応の表記は残す。Node での動きは試験していない。
- 公開するパッケージは `packages/` に置き、全部同じ版で一緒に出す。`packages/pwa`（`@okeru/pwa`）では、実行時の依存を足さない（Valibot は `devDependencies` に置き、`pack.ts` が束ねる）。`src/page.ts` と `src/worker.ts` はブラウザで動くので、`node:*` と `Bun.*` を使わない。`src/finish.ts` は Node でも動かすので `Bun.*` を使わない。
- PR の CI は、変えた所に関わる試験だけを動かす（`scripts/touched.ts` と `scripts/window.ts`。main への push では全部）。知らないファイルは「関わる」になる。ブラウザの試験と関わらない所を足したら `scripts/touched.ts` の一覧へ。
- `packages/webview` の窓（`host/`）と、使う人のヘルパーに入るクレート（`rust/`。npm に入れて配り、crates.io には出さない）だけは Rust で書く。触ったら `mise run lint:rust`・`mise run test:rust`・`mise run test:window`・`mise run test:launch`・`mise run test:keys`・`mise run test:upload`・`mise run test:system`・`mise run test:fetch`・`mise run test:outside`・`mise run test:sites`・`mise run test:disk`・`mise run test:secrets`・`mise run test:awake`・`mise run test:power`・`mise run test:menus`・`mise run test:recover`・`mise run test:paste`・`mise run test:devices`・`mise run test:closing`・`mise run test:look`・`mise run test:tabs`・`mise run test:makers`・`mise run test:dev`・`mise run test:update`・`mise run test:helper`・`mise run test:rust:helper`・`mise run test:programs`・`mise run test:errors`・`mise run test:media`（画面が無ければ `xvfb-run -a` を付ける）を通す。インストーラー（`src/installer/`）を触ったら `mise run test:installer`（このパソコンに入れて消す）も。窓に関わる所が前に公開した版と同じなら、CI も Release も窓を作り直さず、試し直しもしない（`scripts/window.ts`）。窓の試験に関わる物を `packages/webview` の外に足したら、そこの一覧にも足す。ふだんの CI が窓を試すのは Linux（x64）だけで、全部の OS で試すのは npm に出す前だけ（`release/<版>` の枝で PR のうちに試し、試していなければ Release が試す。alpha では Mac を飛ばす。Intel の Mac には対応しない）。Mac や Windows だけのコードを変えた PR では、マージの前に`gh api -X POST repos/aozame-io/okeru/actions/workflows/window-every.yml/dispatches -f ref=<ブランチ>` で、全部の OS で試す。`notices.ts` が知らないライセンスで止まったら、配る側に何を求めるかを読んでから `FINE` に足す。
- 公開する 3 つのパッケージの `package.json`・`pack.ts`・設定の読み方を変えたら、`mise run test:together`（固めて新しいプロジェクトに入れ、使う人と同じ手順で動かす）を通す。毎晩 `samples.yml` も動かす。
- `packages/mobile` は Xcode と Android Studio のプロジェクトを書き出す（`native/` だけ Swift と Java）。触ると PR の「スマホ」（`mobile.yml`）が、Android のエミュレーターで動かす。iPhone と iPad は、Mac の機械が少ないので手で起動する（`gh api -X POST repos/aozame-io/okeru/actions/workflows/mobile.yml/dispatches -f ref=<ブランチ>`。画面・Swift・Xcode のプロジェクトを変えたら、マージの前に 1 回）。どちらも必須のチェックではないので、合格を自分で確かめる。手元では `mise run test:mobile -- <iphone|ipad|android>`。
- `packages/pwa/src/workerSource.ts` は `src/worker.ts` から `mise run build` が書き出す。手で直さない。
- `keep`・`resend`・`visited`・`onReceived()` のどれも使わないアプリには、その分のコードを除いた小さいワーカーが入る（`src/worker/more.ts` の代わりに `less.ts`）。使う人を選ぶ機能をワーカーに足すときは `more.ts` から出し、`less.ts` に何もしない形を足す。
- 「対応した」と書くのは、`packages/pwa/e2e/apps` に本物のアプリを置き、`mise run test:apps` で動いたものだけ。
- 版を上げた PR を main に入れると、npm に公開される（`docs/RELEASE.md`）。版は `mise run release:version -- <alpha|beta|rc|patch>` で上げ、枝の名前を `release/<版>` にする。マージの前に main の最新を取り込む（どちらも、早く出すため）。
- プレリリース（`-alpha.N`・`-beta.N`・`-rc.N`）に上げる PR は、Claude がマージしてよい（あおきさんの決定）。
- 正式版（`x.y.z`）に上げる PR は、Claude がマージせず、「リリースの承認」もしない。`PUBLIC_RELEASE` を `true` にするのも、人に頼まれない限りしない。
