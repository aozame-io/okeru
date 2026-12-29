# コマンド

```text
okeru-webview <folder> --id <id> [options]
okeru-webview installer <app> [options]
```

`npx @okeru/webview` か `bunx @okeru/webview` で動かします。`package.json` の scripts の中では `okeru-webview` です。

## アプリを作る

`<folder>` は、`index.html` と `manifest.webmanifest` の入った、ビルドのフォルダーです。

| 指定                      | 意味                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------- |
| `--id <id>`               | ほかのアプリと重ならない名前。`io.example.app` など。必ず書く。あとから変えない             |
| `--out <folder>`          | 書き出すフォルダー（`native`）。ほかのものが入ったフォルダーには触らず、エラーにする        |
| `--app-version <version>` | OS に出る版（`package.json` の版）                                                          |
| `--allow <what>`          | アプリがパソコンの何を使うか（[一覧](../permissions.md)）。いくつも使うなら、その数だけ書く |
| `--mac <kind>`            | `arm64`（Apple シリコン）か `x64`（Intel）。Mac で、その種類だけで動く小さいアプリを作る    |

## インストーラーを作る

`<app>` は、アプリの入ったフォルダーです（`native`）。

| 指定               | 意味                                                                     |
| ------------------ | ------------------------------------------------------------------------ |
| `--out <folder>`   | 書き出すフォルダー（`release`）                                          |
| `--maker <name>`   | 作った人。`"Example <hello@example.com>"` など（アプリの名前）           |
| `--choices`        | [入れる人が選べる](../installer.md#入れる人が選べるようにする)ようにする |
| `--license <file>` | 使用許諾の文                                                             |
| `--welcome <file>` | 最初に出す文                                                             |
| `--picture <file>` | 出す PNG の絵（[大きさ](../installer.md#見た目を変える)）                |

`--help` でこの一覧が、`--version` で版が出ます。間違いがあると、終了コード 1 で終わります。
