# 自動更新

アプリが新しいバージョンを自動で確認し、ダウンロードして、自分自身を更新できるようになります。ページでの使い方は [`@okeru/pwa` の更新](../pwa/updates.md)と同じで、`startPwa()` の代わりに `startUpdates()` を使います。

必要なものは、ファイルを公開する場所（GitHub Releases など）と、更新用の鍵です。鍵は無料で作成できます。アプリは、この鍵で署名されたバージョンだけを受け入れます。公開先のサーバーに侵入されても、別のプログラムがユーザーに届くことはありません。

## 準備（最初の 1 回だけ）

更新用の鍵を作成します。

```sh
bunx @okeru/webview update-key --id io.example.app
```

`okeru.config.ts` に書く内容が表示されます。`from` には、ファイルを公開する場所の URL を指定します。

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    update: {
      from: 'https://github.com/example/my-app/releases/latest/download',
      publicKey: 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a',
    },
  },
});
```

> [!WARNING]
> 秘密鍵は、ホームフォルダーの `.okeru/io.example.app.pem` に保存されます。安全な場所にコピーを保管し、誰にも渡さないでください。秘密鍵をなくすと、配布済みのアプリは二度と自動更新できません。秘密鍵が漏れ、公開先にもファイルを置かれると、ユーザーのパソコンに任意のプログラムを入れられてしまいます。

## 新しいバージョンが届いたことを知らせる

新しいバージョンのダウンロードと検証が終わると、`ready` が `true` になります。`update()` を呼び出すと、アプリを終了し、新しいバージョンで開き直します。

```ts
import { startUpdates } from '@okeru/webview/page';

const updates = startUpdates();
const button = document.querySelector<HTMLButtonElement>('#update')!;

updates.subscribe(({ ready, version }) => {
  button.hidden = !ready;
  button.textContent = `Update to ${version}`;
});
button.addEventListener('click', () => {
  updates.update();
});
```

ボタンが押されなくても、アプリを終了したときに更新され、次に開くと新しいバージョンになっています。ただし、更新にパスワードなどの入力が必要な環境では、終了時の更新は行いません。

> [!WARNING]
> `update()` はアプリのすべてのウィンドウを閉じるため、保存していない入力内容は失われます。`beforeunload` で確認のダイアログを表示するページでは、ここでもダイアログが表示され、ユーザーがキャンセルすると更新しません。

`startUpdates()` を呼び出さなければ、新しいバージョンの確認は行われません。ブラウザでは何も起こらないので、同じビルドをウィンドウとブラウザの両方で使えます。

```ts
import { startPwa } from '@okeru/pwa';
import { isInWindow, startUpdates } from '@okeru/webview/page';

const options = { every: 30 };
const app = isInWindow() ? startUpdates(options) : startPwa(options);
```

## 更新するタイミングを決める

オプションの名前と意味は、`startPwa()` と同じです。

| オプション | 省略時の値 | 説明                                                                                                                                         |
| ---------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `every`    | `60`       | アプリを開いている間に、新しいバージョンを確認する間隔（分）。アプリを開いたときと戻ったときにも確認する。`0` にすると、定期的な確認をしない |
| `within`   | 期限なし   | 新しいバージョンの準備ができてから、自動で更新するまでの時間（分）。予定時刻は `until` で取得できる                                          |
| `reload`   |            | 新しいバージョンの準備ができると、5 秒ごとに呼び出される関数。`true` を返すと更新する。操作する人がいない画面などで使う                      |

```ts
import { startUpdates } from '@okeru/webview/page';

const updates = startUpdates({ every: 10, within: 50 });
const notice = document.querySelector('#notice')!;

updates.subscribe(({ until }) => {
  notice.textContent =
    until === undefined ? '' : `Updates by itself at ${until.toLocaleTimeString()}`;
});
```

> [!WARNING]
> `within` と `reload` による更新では、入力中でもアプリを終了します。`pagehide` で[入力内容を保存](../pwa/updates.md#更新の期限を設定する)してください。

更新に失敗したバージョンは、アプリが何度も終了しないように、`within` と `reload` では 24 時間再試行しません。ボタンからは、いつでも再試行できます。

## 新しいバージョンを公開する

1. `package.json` のバージョンを上げます。`1.2.3` のような形式にしてください。古いバージョンに戻る更新は行われません
2. これまでと同じように、アプリと[インストーラー](installer.md)を作成します。インストーラーと同じフォルダーに、`update-windows.json` のような小さなファイルも出力されます。最新バージョンの情報を記録した、署名済みのファイルです。macOS では、更新用の `.zip` も出力されます
3. `release` のすべてのファイルを、`from` に指定した場所へアップロードします。`.json` は最後にアップロードしてください

GitHub Releases で公開する場合は、[3 つの OS 向けのワークフロー](three-systems.md)をもとにします。秘密鍵のファイルの内容を、リポジトリの Secrets に `OKERU_UPDATE_KEY` という名前で登録し、インストーラーを作成するステップに渡します。

```yaml
- run: bunx @okeru/webview installer native
  env:
    OKERU_UPDATE_KEY: ${{ secrets.OKERU_UPDATE_KEY }}
```

続けて、3 つの OS での作成が終わったあとにリリースを作成するジョブを追加します。

```yaml
release:
  needs: app
  runs-on: ubuntu-latest
  permissions:
    contents: write
  steps:
    - uses: actions/checkout@v7
    - uses: actions/download-artifact@v8
      with:
        path: release
        merge-multiple: true
    - run: gh release create "v$(jq -r .version package.json)" release/*
      env:
        GH_TOKEN: ${{ github.token }}
```

アプリはログインせずにダウンロードするため、リポジトリは公開されている必要があります。

アプリを配布する前に、更新できることを確認してください。あるバージョンをインストールし、次のバージョンを公開してから、更新ボタンを押します。`update` を設定せずに配布したアプリは、自動では更新できません。`update` を設定した最初のバージョンは、ユーザーに手動でインストールしてもらう必要があります。

## OS ごとの動作

| OS      | 更新の方法                                                                                                                                                           |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS   | アプリを同じ場所で置き換える。ユーザー本人がインストールしたアプリで、フォルダーに書き込めることが条件。管理者のユーザーは「アプリケーション」フォルダーに書き込める |
| Windows | 画面を表示せずにインストーラーを実行する。すべてのユーザー向けにインストールした場合は、管理者の許可を求める                                                         |
| Linux   | `.deb` を `apt-get` でインストールする。`pkexec` を使い、更新のたびにパスワードの入力を求める                                                                        |

次のアプリは自動では更新できません。新しいインストーラーで、手動で更新してもらってください。

- macOS で、`.dmg` の中から直接開いているアプリと、`.pkg` ですべてのユーザー向けにインストールしたアプリ
- Linux で、`.deb` 以外の方法でインストールしたアプリ

macOS や Windows の[署名](signing.md)は、自動更新を使う場合も引き続き必要です。署名用の証明書はアプリの作成者を OS に証明するもので、更新用の鍵は、新しいバージョンの作成者をアプリが確認するためのものです。

## 更新できない場合

エラーは、ページのコンソールに警告として表示されます。オフラインの場合は、あとで自動的に再確認します。

| 状況                                         | 対処方法                                                                                                                                   |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 新しいバージョンが見つからない               | `from` の URL の末尾に `/update-windows.json`（OS に応じたファイル名）を付けて、ブラウザで開く。ログインせずにダウンロードできる必要がある |
| 鍵が見つからず、インストーラーを作成できない | 秘密鍵のファイルを元の場所に戻すか、`OKERU_UPDATE_KEY` に設定する                                                                          |
| 鍵を変更したい                               | 新しい `publicKey` を設定したバージョンを、古い鍵で署名して公開する。その次のバージョンからは、新しい鍵で署名する                          |
| `--mac` の指定を変更した                     | `.json` のファイル名も変わり、配布済みのアプリは以前の名前のファイルを探し続ける。途中で変更しない                                         |

検証を省略するオプションはありません。`from` には `https://` で始まる URL だけを指定できます。
