# 署名

署名されていないアプリをダウンロードして開くと、macOS と Windows では警告が表示されるか、開くことができません。アプリを作成したパソコンではこの問題に気付けないので、別のパソコンで試してください。

[macOS](#macos) と [Windows](#windows) の準備が済んでいれば、`--sign` を付けるだけで、署名したインストーラーを作成できます。

```sh
bunx @okeru/webview dist --id io.example.app
bunx @okeru/webview installer native --sign
```

macOS では、署名に加えて公証も必要です。公証は、Apple がアプリを自動で検査し、問題がないことを記録する仕組みです。

| OS      | `--sign` の処理                                                                                                                                                                                                                                                           |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS   | Hardened Runtime を有効にしてアプリに署名し、`.dmg`（または `.pkg`）を作成して署名する。続けて Apple の公証を受け、その結果をインストーラーに添付する。カメラやマイクの[権限を指定](permissions.md)したアプリには、それらを使うための許可（エンタイトルメント）も追加する |
| Windows | アプリ、インストーラー、アンインストーラーに署名する                                                                                                                                                                                                                      |
| Linux   | 何もしない。ダウンロードした `.deb` は、署名がなくてもインストールできる                                                                                                                                                                                                  |

[独自のプログラム（ヘルパー）](helper.md)を同梱したアプリでは、`--sign` が先にヘルパーにも署名します。macOS ではヘルパーにも Hardened Runtime が有効になり、ヘルパーに付いているエンタイトルメントはそのまま残ります。Bun で作ったヘルパーには専用のエンタイトルメントが必要なので、[ビルドするときに付けてください](helper.md#ヘルパーにも署名する)。

`--sign` を付けない場合は、署名しません。[okeru.config.ts の `installer`](api/config.md) に `sign: true` と書くと、毎回署名します。[証明書を指定](#証明書が複数ある場合)する `sign: { … }` も同じです。一度だけ署名を省くには、`--no-sign` を付けます。証明書が見つからない場合は、署名せずに続けることはなく、エラーになります。

## macOS

[Apple Developer Program](https://developer.apple.com/programs/) のメンバーシップ（有料、1 年ごとに更新）と、Xcode をインストールした Mac が必要です。メンバーシップの登録は、ご自身で行ってください。残りの準備は、次のコマンドで進められます。

```sh
bunx @okeru/webview signing
```

このコマンドは、準備の状況を確認して次の手順を表示します。必要な Apple のページをブラウザで開き、Apple に提出するファイルを Finder で表示します。Apple からダウンロードした証明書（`.cer`）と公証用のキー（`.p8`）は、それぞれコマンドに渡してください。すべての項目に ✓ が付いたら、準備は完了です。

```sh
bunx @okeru/webview signing ~/Downloads/developerID_application.cer
bunx @okeru/webview signing ~/Downloads/AuthKey_ABCDE12345.p8 --issuer 12345678-90ab-cdef-1234-567890abcdef
```

1. **証明書**は、アプリの作成者を証明するものです。秘密鍵と証明書の申請ファイルはコマンドが作成し、受け取った証明書はキーチェーンに登録します。証明書を作成できるのは、メンバーシップの Account Holder だけです。`--choices` を付けてインストーラーを作成する場合は、同じ申請ファイルで「Developer ID Installer」証明書も作成し、同じようにコマンドに渡します
2. **公証用のキー**は、`--sign` が Apple に公証を依頼するときに使います。App Store Connect の **Team Keys** で、アクセス権を **Developer** にして作成します。Issuer ID は、キーの一覧の上に表示されています。ファイルをダウンロードできるのは 1 回だけなので、安全な場所に保管してください。コマンドは、キーをキーチェーンにも保存します

初めて署名するときに、`codesign` にキーの使用を許可するかを macOS が確認します。**常に許可**を選んでください。

Xcode で作成した証明書も、キーチェーンにあれば使えます。Apple の証明書の有効期間は、現在 1 年です。コマンドは有効期限を表示し、残り 30 日を切ると更新の手順を案内します。期限が切れても、それまでに署名したアプリは引き続き開けます。

## Windows

アプリを [Microsoft Store だけで公開](store.md)する場合、この準備は不要です。Store が無料で署名します。

[Windows SDK の SignTool](https://developer.microsoft.com/windows/downloads/windows-sdk) と、Windows に信頼されている証明書が必要です。両方がそろっているかは、`bunx @okeru/webview signing` で確認できます。

証明書は購入する必要があり、販売元による本人確認があります。費用と利用できる国は、[Microsoft の比較](https://learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options)で確認してください。秘密鍵は、専用のデバイスに入って届くか、サービス側で保管されます。

GitHub Actions で署名する場合はサービスを、手元のパソコンだけで署名する場合はどちらかを選びます。

- **デバイスの場合**: デバイスを接続し、ドライバーをインストールします。`--sign` が、Windows の証明書ストアから証明書を見つけます
- **サービスの場合**: ファイルに署名するコマンドを設定します。ファイルのパスが入る位置に `{file}` と書きます。Azure Artifact Signing では、[Microsoft の手順](https://learn.microsoft.com/en-us/azure/artifact-signing/how-to-signing-integrations)で必要なファイルを用意し、次のように書きます

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

const timestamp = ['/tr', 'http://timestamp.acs.microsoft.com', '/td', 'SHA256'];
const service = ['/dlib', 'C:/signing/Azure.CodeSigning.Dlib.dll', '/dmdf', 'metadata.json'];

export default defineConfig({
  webview: {
    installer: {
      sign: {
        windows: {
          command: ['signtool', 'sign', '/fd', 'SHA256', ...timestamp, ...service, '{file}'],
        },
      },
    },
  },
});
```

署名したアプリでも、開いた人が少ないうちは警告が表示されることがあります。利用者が増えると表示されなくなります。高価な証明書を使っても、この動作は変わりません。

## GitHub Actions で署名する

サーバーでは、`--sign` は秘密の情報を環境変数から読み取ります。macOS 用の 5 つの情報は、準備を済ませた Mac で次のコマンドを実行すると、リポジトリの Secrets に登録されます。先に [`gh`](https://cli.github.com) をインストールし、`gh auth login` でログインしてください。

```sh
bunx @okeru/webview signing --github example/my-app
```

[3 つの OS 向けのワークフロー](three-systems.md)では、インストーラーを作成するステップを次のように変更します。

```yaml
- run: bunx @okeru/webview installer native --sign
  env:
    OKERU_APPLE_CERTIFICATE: ${{ secrets.OKERU_APPLE_CERTIFICATE }}
    OKERU_APPLE_CERTIFICATE_PASSWORD: ${{ secrets.OKERU_APPLE_CERTIFICATE_PASSWORD }}
    OKERU_APPLE_KEY: ${{ secrets.OKERU_APPLE_KEY }}
    OKERU_APPLE_KEY_ID: ${{ secrets.OKERU_APPLE_KEY_ID }}
    OKERU_APPLE_ISSUER_ID: ${{ secrets.OKERU_APPLE_ISSUER_ID }}
    OKERU_WINDOWS_CERTIFICATE: ${{ secrets.OKERU_WINDOWS_CERTIFICATE }}
    OKERU_WINDOWS_CERTIFICATE_PASSWORD: ${{ secrets.OKERU_WINDOWS_CERTIFICATE_PASSWORD }}
```

| Secret                                                            | 内容                                                                                                                                      |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `OKERU_APPLE_CERTIFICATE`、`OKERU_APPLE_CERTIFICATE_PASSWORD`     | 証明書と秘密鍵を含む `.p12` を Base64 にしたものと、そのパスワード                                                                        |
| `OKERU_APPLE_KEY`、`OKERU_APPLE_KEY_ID`、`OKERU_APPLE_ISSUER_ID`  | `AuthKey_….p8` の内容すべて、ファイル名に含まれるキー ID、Issuer ID                                                                       |
| `OKERU_WINDOWS_CERTIFICATE`、`OKERU_WINDOWS_CERTIFICATE_PASSWORD` | `.pfx` を Base64 にしたものと、そのパスワード。ファイルがある場合だけ指定する。Windows に信頼される新しい証明書は、この形では発行されない |

Windows の署名にサービスを使う場合は、`windows.command` を設定し、サービスの認証情報をこのステップの `env` に追加します。一方の OS の準備しかできていない場合は、その OS だけに `--sign` を付けてください。

Xcode で作成した証明書を使う場合は、キーチェーンアクセスから `.p12` で書き出し、Secrets を手動で登録してください。

環境変数で渡した証明書は、キーチェーン（Windows では証明書ストア）に一時的に登録され、コマンドが終わると削除されます。秘密の情報は、メッセージにも、実行中のプロセスの一覧にも表示されません。設定ファイルには秘密の情報を指定する項目がないので、okeru.config.ts には書かないでください。

## 証明書が複数ある場合

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    installer: {
      sign: {
        mac: { team: 'ABCDE12345' },
        windows: { certificate: 'Example Inc.' },
      },
    },
  },
});
```

| オプション            | 省略時の値                      | 説明                                                                                                       |
| --------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `mac.team`            | 1 つしかなければ、その証明書    | 証明書が属するチームの ID                                                                                  |
| `mac.profile`         | `okeru`                         | キーチェーンに保存した公証用のキーの名前。`notarytool` で自分で保存した場合に指定する                      |
| `mac.notarize`        | `true`                          | `false` にすると、公証を受けずに署名だけを行う。ダウンロードしたアプリは、ほかの Mac では開けない          |
| `windows.certificate` | 1 つしかなければ、その証明書    | 証明書の名前の一部、または拇印                                                                             |
| `windows.timestamp`   | `http://timestamp.digicert.com` | 署名した日時を証明するタイムスタンプサーバーの URL。日時の記録により、証明書の期限が切れたあとも署名は有効 |
| `windows.command`     |                                 | `{file}` に署名する別のコマンド。指定すると、Windows のほかのオプションは使われない                        |

## 動作確認の範囲

自分たちで作成したテスト用の証明書を使い、macOS と Windows で、署名、タイムスタンプ、カメラのエンタイトルメント、署名したアプリの起動、終了後に証明書がパソコンに残らないことを確認しました。**まだ確認していない項目:** Apple が発行した証明書、実際の公証の結果、Windows に信頼されている証明書。

## `NOTICES.txt` を削除しない

`NOTICES.txt` には、ウィンドウを表示するプログラムに使われているソフトウェアのライセンスが記載されています。アプリと一緒に配布する必要があります。
