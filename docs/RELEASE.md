# リリース（npm への公開）

マージしただけでは何も公開されない。公開するのは、人が Actions の **Release** を、**publish** にチェックを入れて起動したときだけ（`.github/workflows/release.yml`。中身は `scripts/release.ts`）。

チェックを入れずに起動すると練習になる。CI が通っているか、同じ版が npm に無いかを見て、固めた物を npm で入れる試験をするところまで動き、公開できない理由があれば警告に並ぶ。

## 最初の 1 回だけ

Trusted Publishing（トークンを置かない公開）は、npm にもうある名前にしか設定できない。先に中身の無い版で名前を作る。2FA を有効にしたアカウントで行う。

1. ターミナルで名前を作る。`login` が終わってから次を貼る

   ```sh
   npx npm@latest login
   ```

   ```sh
   d=$(mktemp -d)
   echo '{"name":"okeru","version":"0.0.0-placeholder.0","license":"MIT"}' > "$d/package.json"
   npx npm@latest publish "$d" --access public --tag latest
   ```

2. <https://www.npmjs.com/package/okeru/access> の Trusted Publisher → GitHub Actions に次を入れる
   - Organization or user: `aozame-io`
   - Repository: `okeru`
   - Workflow filename: `release.yml`
   - Environment name: `npm`
   - Allowed actions: `npm publish`
3. 同じページの Publishing access を **Require two-factor authentication and disallow tokens** にする
4. リポジトリを公開にする。非公開のままだと、来歴の証明（provenance）が付かない
5. `package.json` から `"private": true` を消す PR を入れる

信頼の設定は、作ってから 2 日以内に 1 回公開に成功しないと失効する。公開の直前に行う。

## 毎回

1. `package.json` の `version` を上げる PR を入れる
2. main の CI が通ったら、Actions → Release → Run workflow で **publish** にチェックを入れて起動する

プレリリース（`0.1.0-alpha.1` など）は、`latest` ではなく `alpha` などの名前で出る。

途中で落ちたら: npm に出る前なら、直して起動し直す。npm には出たのにタグが無いときは、落ちたジョブだけを Actions の画面から動かし直す。
