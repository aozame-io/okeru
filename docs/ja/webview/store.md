# Microsoft Store での公開

Microsoft Store からインストールしたアプリは、Windows で警告が表示されずに開きます。署名は Store が行うので、証明書を購入する必要はありません。開発者の登録も、個人・会社を問わず無料です。その代わり、公開の前に [Microsoft の審査](https://learn.microsoft.com/windows/apps/publish/store-policies)があり、通常は数営業日かかります。

対象は Windows だけです。自分で配布する場合は、[インストーラー](installer.md)を作成して[署名](signing.md)してください。

## Store でのアプリの情報を設定する

1. [開発者として登録](https://storedeveloper.microsoft.com)します。個人のアカウントを、あとから会社のアカウントに変更することはできません
2. [パートナー センター](https://partner.microsoft.com/dashboard)でアプリの名前を予約します。マニフェストの `name` と同じ名前にしてください
3. **製品 ID**（Product identity）に表示される 3 つの値を、設定ファイルにコピーします

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    id: 'io.example.app',
    installer: {
      store: {
        name: '12345Example.Notes',
        publisher: 'CN=01234567-89AB-CDEF-0123-456789ABCDEF',
        publisherName: 'Example',
      },
    },
  },
});
```

| オプション      | パートナー センターでの項目名                                                                                                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`          | `Package/Identity/Name`                                                                                                                                                                                            |
| `publisher`     | `Package/Identity/Publisher`                                                                                                                                                                                       |
| `publisherName` | `Package/Properties/PublisherDisplayName`                                                                                                                                                                          |
| `languages`     | なし。アプリの言語を `['ja', 'en-us']` のように、主な言語から順に指定する。省略すると、[アプリ名](languages.md#アプリ名)を指定した言語を使う。それがなければマニフェストの `lang`、どちらもなければ `en-us` になる |

どの値も、公開して問題のない情報です。

## パッケージを作成する

[Windows SDK](https://developer.microsoft.com/windows/downloads/windows-sdk) をインストールした Windows で、次のコマンドを実行します。

```sh
bunx @okeru/webview
bunx @okeru/webview installer --store
```

`release` に `.msix` が出力されます。`--store` を付けなければ、これまでどおりインストーラーを作成するので、両方を用意することもできます。

- バージョンは `1.2.3` の形で、`1.0.0` 以上にしてください。`0.9.0` や `1.2.3-beta.1` は Store で使えません
- 256x256 以上のアイコンが必要です
- 作成した `.msix` はまだ署名されていないため、そのまま開いてインストールすることはできません

GitHub Actions の Windows には、SDK が入っています。[3 つの OS 向けのワークフロー](three-systems.md)では、インストーラーを作成するステップの後に、次のステップを追加します。

```yaml
- if: runner.os == 'Windows'
  run: bunx @okeru/webview installer --store
```

## 提出する前に試す

Store からインストールしたアプリでは、一部の動作が変わります。次のコマンドを使うと、Store からインストールしたときと同じ状態のアプリを、自分のパソコンで試せます。

```sh
bunx @okeru/webview installer --store --try
```

先に、Windows の設定の**開発者向け**で、開発者モードをオンにしてください。コマンドを実行すると、アプリがスタートメニューに追加されます。アプリを変更したら、もう一度実行してください。アプリが保存したデータは残ります。試し終わったら、スタートメニューからアンインストールします。

## 提出する

パートナー センターで申請を作成し、`.msix` をアップロードします。画像、説明、年齢区分のほかに、次の 2 つの入力が必要です。

- **`runFullTrust` を使う理由**。**申請オプション**（Submission options）に入力します。この方法で作成したアプリは、すべて `runFullTrust` を使います。たとえば、次のように書けます。"This is a desktop app (Win32) that shows its own web pages in WebView2. It needs full trust to run as one."
- **プライバシーポリシーの URL**。デスクトップアプリでは、情報を収集しない場合でも必ず求められます

新しいバージョンを公開するときは、バージョンを上げてパッケージを作成し、新しい申請にアップロードします。インストール済みのアプリは、Store が更新します。

## アプリの動作の違い

コードを変更する必要はありません。次の機能は、okeru が Store に合わせた方法で処理します。

| 機能                               | Store からインストールした場合                                                                                                                                             |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [自動更新](updates.md)             | Store が更新する。`update` の設定は使われず、`startPwa()` が新しいバージョンを見つけることもない                                                                           |
| [ログイン時の自動起動](login.md)   | 同じように使える。ただし、ユーザーが Windows の設定でオフにした場合は、ユーザー本人しかオンに戻せず、`setOpensAtLogin()` は `NotAllowedError` になる                       |
| [ターミナルのコマンド](command.md) | 最初から使える。オフにできるのはユーザーだけで、Windows の設定の**アプリ実行エイリアス**から行う。`setCommand(false)` は `NotAllowedError` になる                          |
| [ファイルのメニュー](files.md)     | `fileMenu` の項目は表示されない。`file_handlers` に指定した種類のファイルは、これまでどおりアプリで開ける。ただし、`.tar.gz` のようにドットを 2 つ含む拡張子は対象外になる |
| [リンク](links.md)                 | 同じように使える。スキームは 39 文字まで                                                                                                                                   |
| [通知](notifications.md)           | 同じように使える                                                                                                                                                           |
| アプリが保存したデータ             | 専用の場所に保存され、アプリをアンインストールすると Windows が削除する                                                                                                    |

- インストーラーでインストールしたアプリと、Store からインストールしたアプリは、別のアプリとして扱われます。保存したデータは共有されません
- アプリや[ヘルパー](helper.md)、[実行したコマンド](commands.md)が `AppData` に作成したファイルは、Windows がこのアプリ専用の場所に保存します。ほかのプログラムからは見えません。`AppData` に何かをインストールするツールをアプリから実行した場合も、同じです。ほかのフォルダーへの書き込みは変わりません
- Windows 11 には WebView2 Runtime が入っています。Windows 10 も、ほとんどのパソコンに入っています。入っていない場合でも、Store が自動でインストールすることはありません

## 動作確認の範囲

Windows Server 2025 で、次のことを確認しました。パッケージの作成、自分たちで作成したテスト用の証明書でのインストール、ログイン時の自動起動のオンとオフ、ターミナルのコマンド、リンク、通知、指定した種類のファイルを開く候補への表示、アイコンのメニュー、ヘルパー、データの保存場所、`--try`、アンインストールです。**まだ確認していない項目:** 実際のログインでの起動、ユーザーが Windows の設定で自動起動をオフにしたあとの動作、Store への提出、Microsoft の審査。
