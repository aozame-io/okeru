# ターミナルからアプリを開く

エディターやビューアーでは、`notes .` のように入力して、ターミナルで作業中のフォルダーを開けると便利です。アプリにコマンド名を付け、ユーザーが設定で有効にできるようにします。

```sh
bunx @okeru/webview dist --id io.example.app --command notes
```

[`okeru.config.ts`](api/config.md) では `command: 'notes'` と書きます。コマンド名に使えるのは、英小文字、数字、`-` です。プログラムのファイル名も、同じ名前になります。

## ユーザーがコマンドを有効にできるようにする

コマンドは、アプリをインストールしただけでは使えません。設定画面や[メニュー](menus.md)に、有効にするための項目を用意してください。

```ts
import { hasCommand, setCommand } from '@okeru/webview/page';

const box = document.querySelector<HTMLInputElement>('#command')!;
box.checked = await hasCommand();
box.addEventListener('change', async () => {
  try {
    await setCommand(box.checked);
  } catch (error) {
    if ((error as Error).name === 'InvalidModificationError')
      document.querySelector('#why')!.textContent = 'Another app has this command already.';
  }
  box.checked = await hasCommand();
});
```

ほかのアプリのコマンドを上書きすることはありません。同じ名前のコマンドがすでにある場合、`setCommand(true)` は `InvalidModificationError` で失敗します。

| OS      | コマンドの登録先                                         | アプリを削除したとき                                              |
| ------- | -------------------------------------------------------- | ----------------------------------------------------------------- |
| macOS   | `/usr/local/bin`。パスワードの入力を求められることがある | 残る。削除する前にアプリで無効にするか、そのファイルを削除する    |
| Windows | ユーザーの環境変数 `Path`                                | 削除される                                                        |
| Linux   | `~/.local/bin`                                           | `.deb` でインストールしたアプリを削除すると、コマンドも削除される |

- macOS でパスワードの入力がキャンセルされると、`setCommand()` は `AbortError` で失敗します。`.dmg` の中から直接開いたアプリでは有効にできません。先に「アプリケーション」フォルダーに入れてください
- Windows では、有効にしたあとで開いたターミナルから使えます。すべてのユーザー向けにインストールしたアプリでは、アンインストールしても、ほかのユーザーの `Path` に使われない項目が残ることがあります
- Ubuntu で `~/.local/bin` がまだなかった場合は、次にログインしたときから使えます

## アプリが受け取るもの

`notes`、`notes a.txt`、`notes ./folder` のように入力すると、アプリが開きます。すでに開いている場合は、そのアプリに渡されます。ターミナルでは、すぐに次のコマンドを入力できます。ページは、[ファイルマネージャーから開いたとき](files.md#アプリで開くファイルを登録する)と同じように、`launchQueue` でファイルを受け取ります。[`focus-existing`](links.md#同じウィンドウで開く) を指定すると、開いているウィンドウに届きます。

`-` で始まるオプションには対応していません。ファイル名として扱われます。
