# 自分の窓

`@okeru/webview` は、Web アプリを、自分の窓で開くアプリにします。Mac、Windows、Linux で動きます。ブラウザから入れてもらう必要はありません。画面は OS に入っている部品（WebView）で出すので、ブラウザは一緒に配りません。Rust も要りません。

ブラウザで使ってもらえるアプリなら、これは要りません。`@okeru/pwa` でブラウザから入れられて、新しい版もひとりでに届きます。自分の窓は、アプリをファイルとして配りたいときのものです。

## アプリを作る

```sh
npm install -D @okeru/webview
npm run build
npx @okeru/webview dist --id io.example.app
```

`dist` には `index.html` と `manifest.webmanifest`（または `manifest.json`）が要ります。アプリは `native` に入ります。

| OS      | `native` の中身                                                |
| ------- | -------------------------------------------------------------- |
| Mac     | `<名前>.app`。Apple シリコンと Intel の両方で動く              |
| Windows | `<名前>.exe` と、一緒に使うファイル。フォルダーごと配る        |
| Linux   | プログラム `<名前>` と、一緒に使うファイル。フォルダーごと配る |

できるのは、コマンドを動かした OS のアプリです。3 つとも作るときは、GitHub Actions などで、それぞれの OS で動かします。

| 指定            | 意味                                                                                                                              |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `--id`          | ほかのアプリと重ならない名前。アプリが保存したものはこの名前で探すので、あとから変えない                                          |
| `--out`         | 書き出すフォルダー（`native`）                                                                                                    |
| `--allow`       | アプリがパソコンの何を使うか（[下](#使うと言っておくもの)）                                                                       |
| `--app-version` | OS に出る版（書かなければ `package.json` の版）                                                                                   |
| `--mac`         | `arm64`（Apple シリコン）か `x64`（Intel）。Mac で作るアプリを、その種類の Mac だけで動く小さいものにする。書かなければ両方で動く |

名前、アイコン、開けるファイルの種類は、manifest（`short_name` か `name`、`icons`、`file_handlers`）から取ります。`background_color` は、画面が出るまでの窓の色になります。アイコンは PNG にします。

## インストーラーを作る

```sh
npx @okeru/webview installer native --maker "Example <hello@example.com>"
```

`release` に入ります。これで入れたアプリは OS のメニューに並び、`file_handlers` に書いた種類のファイルの「このアプリで開く」に出ます。

| OS      | できるもの                                                                                                            |
| ------- | --------------------------------------------------------------------------------------------------------------------- |
| Mac     | `.dmg`。開いて、アプリケーションのフォルダーへ動かす                                                                  |
| Windows | `-setup.exe`。開いた人だけに入り、管理者の許可は要らない。作るパソコンに [NSIS](https://nsis.sourceforge.io) 3 が要る |
| Linux   | `.deb`。Debian、Ubuntu と、それを元にしたもの用                                                                       |

入れる人が決めることはありません。いつもの場所に入ります。Windows では、最後の画面でデスクトップにショートカットを作れます。

### 入れる人が選べるようにする

`--choices` を付けると、選べるインストーラーになります。

| OS      | 選べること                                                     |
| ------- | -------------------------------------------------------------- |
| Mac     | `.dmg` の代わりに `.pkg`。自分だけか、このパソコンを使う全員か |
| Windows | 自分だけか、全員か（管理者の許可が要る）。入れるフォルダー     |
| Linux   | 増えません。`.deb` はいつも全員用で、場所も決まっています      |

新しい版は、前の版がある場所に入ります。アプリを消しても、同じフォルダーのほかのものには触りません。

### 見た目を変える

| 指定               | すること                                                                                                                                                                           |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--welcome <file>` | 最初に出す文（Windows と `.pkg`）                                                                                                                                                  |
| `--license <file>` | 使用許諾の文。Windows と `.pkg` では、同意しないと進めない。`.dmg` と `.deb` ではアプリの隣に入る                                                                                  |
| `--picture <file>` | PNG の絵。Windows では画面の左（164×314 か、その何倍か）。`.dmg` ではアプリの後ろで、窓もこの大きさになる（640×400 など。アプリは横 27%、フォルダーは横 73%、どちらも縦 45% の所） |

Mac では、`.dmg` の並びを Finder が作ります。はじめは、それを許してよいか macOS が聞きます。

Windows で `--choices` を付けたインストーラーは、画面を出さずにも動きます。`/S` に、`/ALLUSERS` か `/CURRENTUSER`、最後に `/D=C:\folder` を付けます。

アプリを作るのと別にしてあるのは、間でアプリに署名できるようにするためです。新しい版は、前の版の上にそのまま入ります。アプリを消しても、アプリが保存したものは残ります。

コードからは `makeInstaller({ app: 'native', outdir: 'release', choices: true })` です。

## 窓の中で使えるもの

覚えることは増えません。インストールした Web アプリが Chrome と Edge で使えるものを、同じ名前で使えます。OS の WebView に無いものは、窓が用意します。

| 画面が使うもの                                                          | 窓がすること                                                                                           |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `showOpenFilePicker()`、`showSaveFilePicker()`                          | OS のファイルを選ぶ画面を出す                                                                          |
| ファイルの `getFile()`、`createWritable()`                              | 選ばれたファイルを読む、書く。途中だけ書き換えることもできる（`seek`、`truncate`、`keepExistingData`） |
| `showDirectoryPicker()`                                                 | 本人が選んだフォルダーを渡す。中のものを読み書きできる                                                 |
| `launchQueue`                                                           | 一緒に開いたファイルを渡す                                                                             |
| `beforeunload`                                                          | 失われるものがあれば、閉じる前に確かめる                                                               |
| `blob:` や `data:` への `download` つきのリンク                         | 保存する場所をたずねる                                                                                 |
| `document.title`                                                        | 窓の名前にする                                                                                         |
| クリックで動く、アプリのページへの `window.open()` と `target="_blank"` | もう 1 つの窓で開く                                                                                    |
| `window.close()`                                                        | 閉じる。上と同じく、先に確かめる                                                                       |
| `alert()`、`confirm()`、`print()`                                       | Mac の WebView に無いので、窓が用意する                                                                |
| ほかのサイトへのリンク                                                  | いつものブラウザで開く                                                                                 |
| アプリの中の動画や音                                                    | 再生するところだけを読む                                                                               |

窓は、前に閉じた場所に、同じ大きさで開きます。

`<input type="file">` で選んだファイルと、窓に落としたファイル（`drop`）も、ブラウザと同じように届きます。`FormData` に入れて `fetch()` で自分のサーバーへ送れます。どこまで送れたかは `XMLHttpRequest` で分かります。気をつけることは3つです。

- 出どころは `app://localhost`（Windows では `http://app.localhost`）です。サーバーの側で許します（CORS）
- `<form action="https://…">` の送信は、画面をほかのサイトへ移すので動きません。`fetch()` で送ります
- 落としたファイルは読むだけです。同じ所に書き戻すなら `showOpenFilePicker()` で選んでもらいます

画面から触れるのは、人が選んだファイルと、一緒に開いたファイルだけです。どこにあるかは画面に伝えません。

## 使うと言っておくもの

次のものは、アプリが使うと言っておいたときだけ動きます。だれかが画面に入りこんでも、言っていないものは使えません。

```sh
npx @okeru/webview dist --id io.example.app --allow notifications --allow "camera=To show you to the others"
```

| `--allow`       | 画面で使うもの                                     | Mac             | Windows    | Linux                 |
| --------------- | -------------------------------------------------- | --------------- | ---------- | --------------------- |
| `notifications` | `Notification`                                     | 使える          | 使える     | 使える                |
| `clipboard`     | `navigator.clipboard.readText()`。毎回は確かめない | 使える          | 使える     | 使える                |
| `camera`        | `getUserMedia({ video: true })`                    | OS が本人に聞く | 使える     | 使える                |
| `microphone`    | `getUserMedia({ audio: true })`                    | OS が本人に聞く | 使える     | 使える                |
| `screen`        | `getDisplayMedia()`                                | 本人が選ぶ      | 本人が選ぶ | 本人が選ぶ            |
| `location`      | `navigator.geolocation`                            | 使えない        | 使える     | GeoClue があれば      |
| `tray`          | `setTray()`（[下の説明](#メニューとトレイとキー)） | 使える          | 使える     | AppIndicator があれば |
| `shortcuts`     | `setShortcuts()`                                   | 使える          | 使える     | X11 なら              |
| `login`         | `setOpensAtLogin()`                                | 使える          | 使える     | 使える                |

`=` のあとの文は、Mac がカメラとマイクを使ってよいか聞くときに出ます。使う人の言葉で書いてください。コードからは `pack({ …, allow: { camera: '会議で顔を映すため', notifications: '' } })` です。

Mac 用に hardened runtime で署名するときは、カメラとマイクに `com.apple.security.device.camera` と `com.apple.security.device.audio-input` も要ります。

## メニューとトレイとキー

Web に名前が無いものなので、`@okeru/webview/page` から読み込みます。ブラウザでは何もしないので、ビルドは1つで両方に使えます。

```ts
import { setMenu, setOpensAtLogin, setShortcuts, setTray, showWindow } from '@okeru/webview/page';

await setMenu([
  {
    label: 'File',
    items: [
      { label: 'Reload', key: 'CmdOrCtrl+R', onClick: () => location.reload() },
      { role: 'separator' },
      { role: 'quit' },
    ],
  },
]);
// The app goes on when its window is closed
await setTray({
  staysOpen: true,
  items: [{ label: 'Open', onClick: showWindow }, { role: 'quit' }],
});
// Also while another app is in front. Those that another app has already come back
const taken = await setShortcuts({ 'CmdOrCtrl+Shift+Space': showWindow });
// Ask the person first
await setOpensAtLogin(true, { hidden: true });
```

- 項目には `label` と、要るものだけ `key`・`checked`・`disabled`・`items`（中のメニュー）を書きます。`role` を書くと OS がします。`undo`・`redo`・`cut`・`copy`・`paste`・`selectAll`・`minimize`・`fullscreen`・`close`・`quit`・`separator` があります
- もう一度呼ぶと、前のものと入れ替わります。印を付けるときも `setMenu()` を呼び直します
- `staysOpen` を付けると、窓を閉じてもアプリは動き続けます
- `setShortcuts()` は、ほかのアプリが前にあっても効くキーです。先に使われていて取れなかったものが返ります
- `setOpensAtLogin()` は、パソコンにログインしたときに開く設定です。本人に聞いてから呼んでください。`hidden` を付けると、窓を出さずに始まります
- Mac ではメニューが画面の上に出ます。終了と編集のメニューは、書かなくても付きます
- トレイの絵を押すと、Windows では窓が戻ります。Mac と Linux ではメニューが開くので、窓を出す項目を入れてください
- Linux のトレイには `libayatana-appindicator3-1`（`.deb` で入れると一緒に入ります）と、トレイを出すデスクトップが要ります（GNOME は拡張機能が要ります）。無いと `setTray()` は失敗します。どこでも効くキーは、仕組みの無い Wayland では取れません
- 窓を隠したままアプリをもう一度開くと、Mac と Linux では窓が戻り、Windows では2つ目のアプリが始まります
- `isInWindow()` で、窓の中かどうかが分かります

## 使えないもの

- **サービスワーカー**。窓の中にはありません。ファイルが全部パソコンにあるので、要りません。新しい版は、もう一度配ります
- **サーバーで描くアプリ**。出せるのは、フォルダーにあるものだけです
- **`/my-app/` のような場所に置く前提のビルド**。`/` に置く形でビルドします
- **自動の更新**。自分を入れ替えるプログラムは、新しい版を本当に作者が作ったのかを確かめる必要があり、作者が鍵を守り続けることになります。安全にできる形ができるまで入れません。アプリから自分のサーバーに最新の版をたずねて、ダウンロードのページへ案内することはできます
- **コマンドを動かすことと、だれも選んでいないファイル**。画面のまちがい1つが、パソコン全体への入り口になります。本人がファイルかフォルダーを選び、画面はそれだけに触れます
- Mac での `prompt()`、ほかのサイトを出す枠。まだ要る人がいないので入れていません。要るときは [Issue](https://github.com/aozame-io/okeru/issues) で教えてください
- Mac のログアウトは、アプリのところで一度止まります。失われるものが無ければアプリは閉じ、あれば確かめます。そのあと、もう一度ログアウトします

## OS ごとに要るもの

| OS      | 要るもの                                                                                                     |
| ------- | ------------------------------------------------------------------------------------------------------------ |
| Mac     | macOS 11 以上                                                                                                |
| Windows | [WebView2 ランタイム](https://developer.microsoft.com/microsoft-edge/webview2/)。Windows 11 には入っています |
| Linux   | WebKitGTK 4.1（Ubuntu と Debian では `libwebkit2gtk-4.1-0`）と、glibc 2.35 以上                              |

## アプリの試験をする

`@okeru/webview/test` は、アプリを本物の窓で開いて、試験から動かします。Mac・Windows・Linux で同じ書き方です。どの試験の道具とも使えます。`bun test` ならこうです。

```ts
import { expect, test } from 'bun:test';

import { open } from '@okeru/webview/test';

test('a note is kept', async () => {
  await using app = await open({ app: 'native' });
  const page = await app.window();
  await page.fill('input[name=note]', 'milk');
  await page.press('Enter');
  expect(await page.text('li')).toBe('milk');

  app.choose('notes.txt');
  await page.click('#save');
  await page.text('#state', 'saved');
});
```

- `click()`・`fill()`・`text()` は、指したものが出るまで最長 10 秒待ちます。`text()` は、2 つ目の言葉が入るまでも待ちます。`evaluate()` は、画面の中で関数を動かします
- `app.choose()` は、次の `showOpenFilePicker()` や `showSaveFilePicker()` で本人が選ぶファイルです。`page.answer(true)` は、次の `confirm()` への返事です。書かなければ「キャンセル」になります。何を聞かれたかは `page.said()` で分かります
- `app.window()` は次の窓、`app.ended` は終わったときの番号です
- 試験にはアプリの写しを使い、何も保存していない状態から始めます。配るアプリに、試験のための入り口はありません
- クリックはマウスではなく、画面の中から起こします。全画面のように本物のクリックが要るものと、`showDirectoryPicker()`、`<input type="file">` は試せません。Content Security Policy は、写しの中だけ、試験に要る分をゆるめます
- 同時に使えるアプリの窓は 5 つまでです
- 画面の無い Linux では、試験のコマンドの前に `xvfb-run -a` を付けます

## 配る前に

- **署名をする**。okeru はしません。署名が無いと、ダウンロードしたアプリに Mac と Windows が警告を出すか、開かせません。署名には自分の証明書が要ります。Mac では Apple の公証も要ります
- **`NOTICES.txt` を残す**。窓に使っている部品のライセンスです。アプリと一緒に配る必要があります
- Windows では、`.exe` に署名してからインストーラーを作り、それにも署名します。Mac では `.dmg` を公証に出します

## 確かめてあること

変更のたびに、小さなアプリを Mac（Apple シリコンと Intel）、Windows、Linux（x64 と arm64）で作り、次のことをしています。

- ファイルを読み書きする
- キーを打って使う（ファイルを選ぶ画面、`confirm()`、保存していないまま閉じる）
- ファイルを選んで、またはマウスで窓に落として、サーバーへ送る
- インストーラーで入れて、消す
- 開くまでの時間と、64 MB のファイルを読み書きする時間を測り、遅すぎれば落とす
- フォルダーを開き、クリップボードを使う。Windows と Linux では通知も。言っていないアプリでは断られることも確かめる
- メニューとトレイの項目を押し、窓を隠したままキーを押し、ログインで開く設定を入れて外す
- 上の試験の道具で、別の小さなアプリを試験する

まだ試していないのは、本物のカメラとマイク（言っていないアプリで断るところも含む）、Mac の通知（許可を押す人がいない）、本当のログイン、`getDisplayMedia()`、本物の証明書で署名したアプリと、Ubuntu のほかの Linux です。
