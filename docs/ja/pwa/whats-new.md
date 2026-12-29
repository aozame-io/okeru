# 新着情報

`@okeru/pwa` の変更を、新しい順に並べています。2 つのパッケージは、いつも同じ版で同時に出ます。窓のほうは [@okeru/webview の新着情報](../webview/whats-new.md)にあります。入っている版は `npx okeru --version` で分かります。

## 0.1.0-alpha.7

2026 年 12 月 29 日

**追加:**

- [`pages`](offline.md#アドレスごとにページを選ぶ) で、`/boards/7` のようなアドレスに、サーバーに聞かずビルドの中のページを開けます
- `offline` も[アドレスごと](offline.md#アドレスごとにページを選ぶ)に書けます
- [`ignore`](offline.md#サービスワーカーが触らないアドレス) で、サービスワーカーが触らないアドレスを決められます
- [`startPwa({ reload })`](updates.md#だれも読み直さない画面) で、だれも触らない画面を、よいときに読み直せます
- [開いたままにするアプリ](always-open.md)のために、端末が眠ったあとも時計どおりにくり返す `every()` と、全画面に切り替える `toggleFullscreen()` を足しました
- `openedAsApp()` で、アイコンから開いたかが分かります。`storageState()` と `askPersist()` は[端末の空き](always-open.md#端末の空き)のための関数です
- `keepAwake({ onChange })` で、[画面が点いたままか](keep-awake.md#うまくいったかを知る)が分かります

**修正:**

- mise など、`package.json` のスクリプトの外でビルドするアプリで、正しくつないであっても `okeru doctor` が失敗していました。注意だけにしました
- `okeru doctor` に、フォルダを絶対パスでも渡せます
- `addToWorker` がページを返した画面でも、新しい版が来たら `ready` が `true` になります
- アプリを全画面のまま読み直しても、`installed` が `true` のままになります
- Firefox で、Next.js のようにサーバーが描くアプリが、つながらないときにブラウザのエラーになっていました。`offline` のページが出るようになりました

## 0.1.0-alpha.6

2026 年 12 月 27 日

**追加:**

- [`okeru doctor`](doctor.md) が、プロジェクトと公開先のまちがいを探し、直し方を言います

## 0.1.0-alpha.4 と 0.1.0-alpha.5

2026 年 12 月 27 日

`@okeru/pwa` に変更はありません。どちらも `@okeru/webview` のための版です。

## 0.1.0-alpha.3

2026 年 12 月 27 日

**変更:**

- パッケージの名前が `@okeru/okeru` から `@okeru/pwa` に変わりました。`package.json` と、読み込んでいる所の名前を書き換えてください。コマンドの名前は `okeru` のままで、アプリを使っている人には何も起きません

## 0.1.0-alpha.2

2026 年 12 月 26 日

**変更:**

- `keep`・`visited`・`resend`・`onReceived()` のどれも使わないアプリでは、サービスワーカーが小さくなりました（圧縮して 7.3 KB から 4.9 KB）
- iPhone 用の画面（`splash`）を速く作れるようになりました

**修正:**

- `logo@2x.png` のような名前のファイルも、つながらないときに出ます

## 0.1.0-alpha.1

2026 年 12 月 25 日

npm に出した最初の版です。
