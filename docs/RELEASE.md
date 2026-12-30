# リリース（npm への公開）

運用は [soroe](https://github.com/aozame-io/soroe/blob/main/docs/RELEASE.md) に合わせる（あおきさんの決定、2026-12-25）。

公開するパッケージは `packages/` に置き、**全部同じ版で、毎回一緒に出す**（変わっていないものも新しい版で出る）。`private: true` のものは出さない。版の元は根元の `package.json` の `version`。**版を上げて main に入れると公開される。** main に入ると Release（`.github/workflows/release.yml`。中身は `scripts/release.ts`）が始まり、その commit の CI（`ci.yml`）が通るのを待ってから、その commit について

1. 版が npm にまだ無いことと、数字が飛んでいないことを確かめ
2. 全パッケージを固め（`pack`）、別のジョブ（`publish`）が GitHub の環境 `npm` で npm に公開し（provenance つき）、dist-tag を寄せ
3. タグ `v<版>` と GitHub のリリース（新着情報の節と、自動生成の PR の一覧）を作る

出るのは版を上げた commit の中身だけで、公開の間も main にほかの PR を入れてよい（あとから入ったものは次の版で出る）。CI が落ちたら何も出さずに止まり、次に main に入った commit で、もう一度同じ版を出そうとする。版を上げていない push では、1 で何もせずに終わる。

## パッケージの名前

npm の組織 `okeru` の下に、全部 `@okeru/…` で出す（あおきさんの決定、2026-12-25）。

| パッケージ       | 場所               | 中身                                                                                                |
| ---------------- | ------------------ | --------------------------------------------------------------------------------------------------- |
| `@okeru/pwa`     | `packages/pwa`     | Web アプリを、ブラウザから入れられるようにする。コマンド名は `okeru`                                |
| `@okeru/webview` | `packages/webview` | Web アプリを、自分の窓で開くアプリにする。コマンド名は `okeru-webview`                              |
| `@okeru/mobile`  | `packages/mobile`  | Web アプリを、iPhone・iPad・Android のアプリにする。コマンド名は `okeru-mobile`。0.2.0-alpha.1 から |

`@okeru/webview` には、4 つの窓（Mac は Apple シリコンだけ、Windows、Linux の x64 と arm64）を全部入れる。合わせても数 MB で、OS ごとにパッケージを分けると npm の名前と登録が 5 つに増えるため。窓に関わる所が前に公開した版と同じなら、その版の窓をそのまま使い、組み立てと、済んでいる試験を省く（決めるのは `scripts/window.ts`）。使うのは、`release.yml` がその版のタグの commit から作ったと、npm の来歴の証明で確かめられた物だけ。違うときは、窓は Release の中で `window.yml` が組み立て、動かしてから出す。alpha では、Mac は組み立てるだけで動かさない（機械の空きを長く待つため。あおきさんの決定、2026-12-29）。beta からは Apple シリコンの Mac で動かす。Intel の Mac には、0.1.0 のあとから対応しない（あおきさんの決定、2026-12-30）。窓も入れない。ふだんの CI は Linux でしか試さないので、Mac と Windows の不具合はここで初めて見つかることがある。そのときは何も公開されない。直しを main に入れると、同じ版のまま出し直す（`release/` の枝なら、マージの前に見つかる）。中で使う部品のライセンスの文（`NOTICES.txt`）も `packages/webview/notices.ts` が作って入れる。

`@okeru/pwa` は 0.1.0-alpha.2 まで `@okeru/okeru` だった（改名はあおきさんの決定、2026-12-26）。古い名前は npm から消す（あおきさんの決定、2026-12-29）。公開から 72 時間を過ぎたパッケージは、直近 1 週間のダウンロードが 300 未満などの[条件](https://docs.npmjs.com/policies/unpublish/)がそろうまで消せない。`native`・`desktop` は、あとで使うかもしれないので空けておく。

組織を取っても、組織の付かない `okeru` という名前は守られない（[npm の説明](https://docs.npmjs.com/about-scopes/)）。まだ入れていない人が `npx okeru` と打つと、npm はその名前のパッケージを動かそうとする。他人に取られないよう、案内だけのパッケージを置いておく。

## 版の上げ方

```sh
mise run release:version -- alpha         # 0.1.0-alpha.1 → 0.1.0-alpha.2
mise run release:version -- beta          # 0.1.0-alpha.2 → 0.1.0-beta.1
mise run release:version -- rc            # 0.1.0-beta.1 → 0.1.0-rc.1
mise run release:version -- patch         # 0.1.0-rc.1 → 0.1.0（正式版）
```

README とガイドの入れるコマンド（`bun add -d @okeru/pwa@alpha` など）のタグも、一緒に書き換わる。プレリリースのあいだはその段のタグが付き、正式版では外れる（`scripts/installCommands.ts`。ずれると `tests/installCommands.test.ts` が落ちる）。タグが無いと、npm は前の正式版を入れ、ガイドの手順が途中で止まる。

書き換わった `package.json`（全パッケージ）・`bun.lock`・README・ガイドを、**`release/<版>` という名前の枝**（`release/0.2.0` など）から PR にして main に入れる。

### 早く出すために

枝の名前が `release/` で始まると、「公開する窓を先に試す」（`.github/workflows/release-window.yml`）が、PR のうちに窓を組み立て、全部の OS で動かす。main に入れたあとの Release は、窓に関わる所が PR の最後の commit と同じなら、そこで試した窓をそのまま出す（決めるのは `scripts/window.ts` の `prepared`）。0.1.0 のときは、マージから npm に出るまでの約 20 分のうち、約 16 分が窓の組み立てと試験だった。

- 試す中身は Release と同じで、減らしていない。まだ終わっていなければ、Release が終わるのを待つ。落ちた・窓に関わる所が変わった・試した窓がもう消えた（14 日）・別の名前の枝だったときは、Release が組み立てて試す
- 窓の試験は、Windows と Linux では 2 台に分けて同時に動かす（前半と後半）。Mac は機械が足りないので 1 台で全部動かす
- main の最新は、**窓に関わる所（`packages/webview` など）が main で変わったときだけ取り込む。** 取り込むと、全部の OS の試験が最初からになる。変わっていなければ取り込まずにマージしてよく、main の CI は窓のほかだけを試す（約 4 分）。変わったのに取り込まないと、Release が窓を作り直して、その分だけ遅れる。取り込むと正式版の承認はもう一度要るので、承認の前に済ませる

- 出せる形は `x.y.z` と `x.y.z-alpha.N` / `-beta.N` / `-rc.N`（番号は 1 から）。数字が飛んだり戻ったりすると、`mise run check`・PR・Release で落ちる（決まりは `scripts/releaseVersion.ts`）
- 最初の版は `0.1.0-alpha.1`。soroe は `0.0.1` から始めた
- プレリリースの dist-tag は `alpha`・`beta`・`rc`。正式版がまだ無いうちは `latest` もその版に寄せる。正式版を出すと、それより古い版を指す dist-tag をその版に寄せる
- 最初の正式版は `0.1.0`（あおきさんの決定、2026-12-29）。その PR で `scripts/release.ts` の `PUBLIC_RELEASE` を `true` にした
- 1.0.0 までは、使う側の書き直しが要る変更は `0.2.0` のように真ん中の数字を上げて出す（`^0.1.0` と書いたアプリに自動では入らない）。`0.1.x` には直しと、書き直しの要らない追加だけを入れる
- 版を変えた PR には自動でラベルが付く（正式版は `release`、プレリリースは `prerelease`）

## 正式版は人が承認する

正式版に上げる PR は、あおきさんが GitHub の画面で承認するまでマージできないようにする（`.github/workflows/release-gate.yml`）。承認は PR の Checks → Release gate → **Review deployments** → `release-approval` → **Approve and deploy**。Claude は承認もマージもしない。プレリリース（`-alpha.N`・`-beta.N`・`-rc.N`）に上げる PR は承認なしで、Claude がマージしてよい（あおきさんの決定、2026-12-25）。

マージの前だけでなく、npm に出す直前にも、Release がその PR の承認の記録を確かめる（`scripts/releaseApproval.ts`）。記録が無ければ何も出さない。プレリリースでは見ない。

マージのボタンも、承認のあとにあおきさんが押す。承認したあとに commit を足すと、承認はもう一度要る。

GitHub の設定は 2026-12-26 に済ませた。

- Settings → Environments の `release-approval`: **Required reviewers** はあおきさん、**Prevent self-review** と **Allow administrators to bypass** はオフ。ブランチは絞らない
- Settings → Secrets and variables → Actions → Variables の `RELEASE_APPROVAL` = `true`
- main のルールの必須チェックに `リリースの承認` と `version を変える PR か`

## 前の版の直しだけを出す

main が次の版（0.2.0）に進んだあとで、0.1 に急ぎの直しだけを出すときは、枝 `0.1.x` を使う。0.1.0 のタグから作った枝で、直しと版上げの PR をこの枝に向けて出す。承認と公開の流れは main と同じで、マージすると、その中身だけが npm に出る。

枝 `0.1.x` から出せるのは、GitHub の設定を次のようにしてある間だけ。

- main のルール（Settings → Rules）の対象に `0.1.x` も入れる。先にこちらを済ませる
- 環境 `npm` の **Deployment branches and tags** に `0.1.x` を足す

同じ直しは main にも入れる。新着情報の節も main に写す。

## npm への認証（Trusted Publishing）

トークンは置かず、GitHub Actions の OIDC で認証する。設定は npm にもうある名前にしか掛けられないので、パッケージを足すときは先に中身の無い版で名前を作る。

1. ターミナルで名前を作る。`login` が終わってから次を貼る

   ```sh
   npx npm@latest login
   ```

   ```sh
   for name in @okeru/<名前>; do
     d=$(mktemp -d)
     echo "{\"name\":\"$name\",\"version\":\"0.0.0-placeholder.0\",\"license\":\"MIT\"}" > "$d/package.json"
     npx npm@latest publish "$d" --access public --tag latest
   done
   ```

2. `https://www.npmjs.com/package/<パッケージ名>/access` の Trusted Publisher → GitHub Actions に次を入れる。**作ってから 2 日以内に 1 回公開に成功しないと失効する**ので、公開の直前に行う
   - Organization or user: `aozame-io`、Repository: `okeru`
   - Workflow filename: `release.yml`、Environment name: `npm`
   - Allowed actions: `npm publish` と **Allow npm dist-tag**（`npm trust github` コマンドでは dist-tag を許せないので、画面で入れる）
3. 同じページの Publishing access を **Require two-factor authentication and disallow tokens** にする

パッケージを足すときは、`packages/<名前>` に置いて版をそろえ、上の表に足す。npm の名前と登録がそろうまでは `private: true` にしておく。公開のときに要る物（`files` に書いた物）は、`release.yml` の `pack` ジョブで作っておく。npm に出す権限（`id-token: write`）を持つ `publish` ジョブには、依存のパッケージを入れない。

## 勝手に公開されないための設定

書き込める人は、別のブランチで `release.yml` を書き換えて起動できる。止めるのはリポジトリの設定で、最初の公開の前に行う。

- Settings → Environments で `npm` を作り、**Deployment branches and tags** を **Selected branches and tags** にして `main` だけを足す
- **Required reviewers** は入れない。入れるとプレリリースの公開も毎回承認待ちになる

main のルール（Settings → Rules）で必須にするチェックは **all-green** の 1 つ（正式版の承認を有効にするときは上の 2 つも）。タグの作成は禁止しない。Release がタグを作れなくなる。

## うまくいかないとき

- **途中で落ちた**: 直してから Release を手で起動し直す。公開済みなら飛ばし、dist-tag とタグとリリースの足りない分だけを作る
- **正式版で「リリースの承認」の記録が無いと言われた**: 承認されていない commit から出そうとしている。前の公開が落ちたあと、ほかの PR が先に main に入ったときなど。承認した PR をマージした commit の Release を回し直す。直しが要るなら、直しの PR も承認してもらってからマージする
- **`ENEEDAUTH`**: npm の設定の組織・リポジトリ・ファイル名・環境名が一字一句合っているか
- **dist-tag で落ちる**: npm の設定で Allow npm dist-tag が入っているか
- **同じ版を出し直したい**: できない。版を上げて出す

## 公開したあとは変えないもの

使う人の端末には、前の版の okeru が書いたものと、前の版の okeru で開いた画面が残っている。次のものは、変えると古い側と話が通じなくなる。足すのはよい。変えるなら、古い形も読めるようにする。

- キャッシュの名前（`okeru:<scope>:build:` / `pins` / `data:`）。変えると、古いキャッシュが消されずに残り、`forget()` でも消えない
- 画面とワーカーの間の言葉（`okeru:build`、`okeru:forget`、`okeruSeen` など。`packages/pwa` の `src/worker/worker.ts` の `hear`）。開いたままの古い画面が、新しいワーカーに話しかける
- 送り待ち（`src/shared/waiting.ts`）と共有（`src/shared/received.ts`）の書き方。前の版が書いたものを、新しい版が読む
- `sw.js` という名前。変えると、前に来た人の端末で古いワーカーが動き続ける
- `start_url` と `id` の既定（書かれなければ `start_url` は `./`、`id` は書かない）。変えると、入れたアプリが別のアプリとして扱われる
