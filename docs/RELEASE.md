# リリース（npm への公開）

マージしただけでは何も公開されない。公開するのは、人が Actions の **Release** を、**publish** にチェックを入れて起動したときだけ（`.github/workflows/release.yml`。中身は `scripts/release.ts`）。

チェックを入れずに起動すると練習になる。CI が通っているか、同じ版が npm に無いかを見て、固めた物を npm で入れる試験をするところまで動き、公開できない理由があれば警告に並ぶ。

## パッケージの名前

npm の組織 `okeru` の下に、全部 `@okeru/…` で出す（あおきさんの決定、2026-12-25）。本体は `@okeru/okeru`、コマンドの名前は `okeru`。

組織を取っても、組織の付かない `okeru` という名前は守られない（[npm の説明](https://docs.npmjs.com/about-scopes/)）。まだ入れていない人が `npx okeru` と打つと、npm はその名前のパッケージを動かそうとする。他人に取られないよう、案内だけのパッケージを置いておく。

## 最初の 1 回だけ

Trusted Publishing（トークンを置かない公開）は、npm にもうある名前にしか設定できない。先に中身の無い版で名前を作る。2FA を有効にしたアカウントで行う。

1. npm の組織 `okeru` を[作る](https://www.npmjs.com/org/create)（無料の Unlimited public packages）
2. ターミナルで名前を作る。`login` が終わってから次を貼る

   ```sh
   npx npm@latest login
   ```

   ```sh
   for name in @okeru/okeru okeru; do
     d=$(mktemp -d)
     echo "{\"name\":\"$name\",\"version\":\"0.0.0-placeholder.0\",\"description\":\"The package is @okeru/okeru\",\"license\":\"MIT\",\"repository\":\"github:aozame-io/okeru\"}" > "$d/package.json"
     echo 'The package is [@okeru/okeru](https://www.npmjs.com/package/@okeru/okeru).' > "$d/README.md"
     npx npm@latest publish "$d" --access public --tag latest
   done
   ```

3. リポジトリを公開にする。非公開のままだと、来歴の証明（provenance）が付かない
4. `package.json` から `"private": true` を消す PR を入れる
5. 公開の直前に、GitHub Actions からの公開を登録する。**2 日以内に 1 回公開に成功しないと失効する**

   ```sh
   npx npm@latest trust github @okeru/okeru --file release.yml --repo aozame-io/okeru --env npm --allow-publish
   ```

6. <https://www.npmjs.com/package/@okeru/okeru/access> と <https://www.npmjs.com/package/okeru/access> の Publishing access を **Require two-factor authentication and disallow tokens** にする

パッケージを足すときは、その名前で 2・5・6 をもう一度行う。Release は今は本体だけを出すので、足すときに `scripts/release.ts` も直す。

## 毎回

1. `package.json` の `version` を上げる PR を入れる
2. main の CI が通ったら、Actions → Release → Run workflow で **publish** にチェックを入れて起動する

プレリリース（`0.1.0-alpha.1` など）は、`latest` ではなく `alpha` などの名前で出る。

途中で落ちたら: npm に出る前なら、直して起動し直す。npm には出たのにタグが無いときは、落ちたジョブだけを Actions の画面から動かし直す。

## 公開したあとは変えないもの

使う人の端末には、前の版の okeru が書いたものと、前の版の okeru で開いた画面が残っている。次のものは、変えると古い側と話が通じなくなる。足すのはよい。変えるなら、古い形も読めるようにする。

- キャッシュの名前（`okeru:<scope>:build:` / `pins` / `data:`）。変えると、古いキャッシュが消されずに残り、`forget()` でも消えない
- 画面とワーカーの間の言葉（`okeru:build`、`okeru:forget`、`okeruSeen` など。`src/worker.ts` の `hear`）。開いたままの古い画面が、新しいワーカーに話しかける
- 送り待ち（`src/waiting.ts`）と共有（`src/received.ts`）の書き方。前の版が書いたものを、新しい版が読む
- `sw.js` という名前。変えると、前に来た人の端末で古いワーカーが動き続ける
- `start_url` と `id` の既定（書かれなければ `start_url` は `./`、`id` は書かない）。変えると、入れたアプリが別のアプリとして扱われる

## 勝手に公開されないための設定

`release.yml` は main からしか公開しないが、書き込める人は別のブランチでその条件を消して起動できる。止めるのはファイルではなく、リポジトリの設定。最初の公開の前に行う。

1. Settings → Environments → New environment で `npm` を作る
2. **Required reviewers** に自分を入れる。1 人で公開するなら **Prevent self-review** はオフのまま
3. **Deployment branches and tags** を **Selected branches and tags** にして、`main` だけを足す

これで、公開のジョブは main から起動し、承認したときだけ動く。

main のルール（Settings → Rules）で必須にするチェックは **all-green** の 1 つ。タグの作成は禁止しない。Release がタグを作れなくなる。
