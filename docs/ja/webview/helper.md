# 独自のネイティブ処理を追加する

Web とウィンドウの機能だけでは足りない場合は、自分で作ったプログラム（**ヘルパー**）をアプリに同梱し、ページから関数のように呼び出せます。

**Rust を使う場合は、[Rust で関数を書く](rust.md)から始めてください。** ヘルパーのビルドは okeru が行い、ページでは型の付いた関数として使えます。このページでは、Go、Swift、C#、TypeScript（Bun）など、実行ファイルを作れるほかの言語で書く方法を説明します。すでにあるプログラムも同梱できます。

同じように WebView でアプリを作るツールの Tauri では、「サイドカー」と呼ばれている仕組みです。

`git` のように、すでにパソコンに入っているプログラムの実行やターミナルの表示には、[コマンドの実行](commands.md)を使います。

このページの方法では、ヘルパーを自分でビルドします。ウィンドウのプログラムをビルドし直す必要はありません。ヘルパーを使わないアプリには、何も追加されません。

## ページから呼び出す

```ts
import { callHelper } from '@okeru/webview/page';

// TypeScript does not know this function yet
declare function showOpenFilePicker(): Promise<FileSystemFileHandle[]>;

const [file] = await showOpenFilePicker();
const lines = await callHelper('count', { empty: false }, [file]);
```

| 引数    | 説明                                                                                                                                                                 |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`  | ヘルパーに依頼する処理の名前。自由に決められる                                                                                                                       |
| `value` | JSON で表せる値。省略できる                                                                                                                                          |
| `files` | [ファイル選択ダイアログ](files.md)などで受け取ったハンドル。`getFile()` で取り出した `File` ではなく、ハンドルをそのまま渡す。ヘルパーにはパスが渡される。省略できる |

戻り値は、ヘルパーが返した値です。型は `unknown` なので、内容を確認してから使ってください。バイナリデータは、Base64 などの文字列に変換して渡す必要があり、1 MB を超えるあたりから遅くなります。[Rust で書いた関数](rust.md)なら、変換せずに渡せます。

## ヘルパーを書く

ヘルパーは、呼び出しごとに 1 行の JSON を標準入力から読み取ります。

```json
{ "id": 1, "name": "count", "value": { "empty": false }, "files": ["/home/me/notes.txt"] }
```

結果は、同じ `id` を付けた 1 行の JSON で標準出力に書き込みます。

```json
{ "id": 1, "value": 12 }
```

処理できなかった場合は、その理由を返します。

```json
{ "id": 1, "error": "the file is empty" }
```

1 行書き込むたびに、標準出力をフラッシュしてください。言語によっては出力がバッファーにたまり、ページに届きません。

TypeScript の例です。

```ts
// helper/main.ts
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';

type Call = { id: number; name: string; value: { empty: boolean }; files: string[] };

async function work({ name, value, files }: Call): Promise<unknown> {
  if (name !== 'count' || files[0] === undefined) throw new Error(`there is no ${name}`);
  const text = await readFile(files[0], 'utf8');
  return text.split('\n').filter((line) => value.empty || line !== '').length;
}

createInterface({ input: process.stdin }).on('line', async (line) => {
  const call = JSON.parse(line) as Call;
  try {
    console.log(JSON.stringify({ id: call.id, value: await work(call) }));
  } catch (error) {
    console.log(JSON.stringify({ id: call.id, error: String(error) }));
  }
});
```

```sh
bun build --compile helper/main.ts --outfile build/helper
```

[okeru の Rust 向けの機能](rust.md)を使わず、`serde_json` だけで書いた場合の例です。

```rust
use serde_json::{Value, json};

fn work(call: &Value) -> Result<Value, String> {
    let file = call["files"][0].as_str().ok_or("there is no file")?;
    let text = std::fs::read_to_string(file).map_err(|error| error.to_string())?;
    let empty = call["value"]["empty"] == true;
    Ok(text.lines().filter(|line| empty || !line.is_empty()).count().into())
}

fn main() {
    for line in std::io::stdin().lines().map_while(Result::ok) {
        let call: Value = serde_json::from_str(&line).unwrap();
        println!("{}", match work(&call) {
            Ok(value) => json!({ "id": call["id"], "value": value }),
            Err(error) => json!({ "id": call["id"], "error": error }),
        });
    }
}
```

Bun で作ったヘルパーには Bun 本体が含まれるため、インストーラーで圧縮する前のサイズは、Linux で約 110 MB になります。上の Rust の例は 1 MB 未満です。

## アプリに同梱する

先にヘルパーをビルドし、そのパスを指定します。

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: { page: 'dist', id: 'io.example.app', helper: 'build/helper' },
});
```

コマンドラインでは `--helper build/helper` と指定します。アプリの出力先（`native`）は毎回作り直されるため、ヘルパーは別のフォルダーに出力してください。

- ヘルパーも、アプリと同じように OS ごとにビルドします。Windows では、指定するパスの `.exe` を省略できます
- macOS のアプリは Apple シリコンの Mac で動作するため、ヘルパーも Apple シリコン向けにビルドします。対応していないヘルパーを指定すると、エラーになります。Intel の Mac でビルドする場合は、ビルドの対象に Apple シリコンを指定してください（Bun では `bun-darwin-arm64`）
- [`okeru-webview dev`](developing.md) でもヘルパーを使えます。ヘルパーをビルドし直したら、コマンドも実行し直してください。自動で入れ替わるのは、[Rust で書いた関数](rust.md)だけです

## ヘルパーの動作

- 最初の呼び出しで起動し、そのまま動き続けます。アプリのすべてのウィンドウが、同じヘルパーを使います。ただし、Windows でアプリをもう一度起動した場合は、ヘルパーも別に起動します
- 複数の呼び出しを同時に受け取ることがあり、結果はどの順番で返してもかまいません。上の Rust の例のように 1 行ずつ処理すると、次の呼び出しは前の処理が終わるまで待ちます
- ヘルパーが終了すると、結果を待っていた呼び出しは `InvalidStateError` で失敗します。次の呼び出しで、もう一度起動します。タイムアウトはないので、すべての呼び出しに必ず結果を返してください
- アプリが終了すると、標準入力が閉じられます。ヘルパーは、それを検知して自分で終了するように作ってください。上の例はどちらもそのように動作します。ファイルの書き込みなどを最後まで終えられるよう、okeru はヘルパーを強制終了しません
- 標準エラー出力と、結果として読み取れない行は、`okeru-webview dev` を実行したターミナルに表示されます
- ヘルパーが受け取る行は、ASCII 文字だけで書かれています。それ以外の文字は `\u3042` の形式になっており、どの JSON ライブラリでも読み取れます。結果は UTF-8 で書き込んでください

## ページに許可される範囲

ページに脆弱性がある場合や、使用しているパッケージに悪意のあるコードが含まれている場合は、そこからもヘルパーを呼び出せます。そのため、okeru は次の制限を設けています。

- ページが呼び出せるのは、同梱したヘルパーだけです。ほかのプログラムを指定することも、コマンドライン引数を渡すこともできません
- `files` で渡せるのは、ユーザーがそのウィンドウで選択したファイルやフォルダー、そのフォルダーの中にあるもの、アプリで開いたファイルだけです。ページが任意のパスを指定することはできません。[パスを指定したファイル操作](disk.md)を使うアプリでは、アクセスできる範囲のパスからページが作ったハンドルも渡せます。ページからは読み取りしかできないファイルも、ヘルパーに渡せます
- iframe で表示したほかのサイトのページからは、呼び出せません

一方、ヘルパー自体の動作は制限されません。**ヘルパーは、ユーザーがそのパソコンでできることを、すべて実行できます。** 処理は用途ごとに分けて、それぞれに名前を付けてください。コマンドを受け取って実行する `run` のような処理は作らないでください。パスは `value` ではなく `files` から受け取ってください。`value` は、サーバーが受け取るリクエストと同じように検証してください。

## 呼び出しが失敗したとき

| エラー              | 原因                                                                             |
| ------------------- | -------------------------------------------------------------------------------- |
| `Error`             | ヘルパーが `error` を返した。メッセージはその文字列                              |
| `NotAllowedError`   | アプリにヘルパーがない。または、そのウィンドウで選択されていないファイルを渡した |
| `InvalidStateError` | ヘルパーが起動しない。または、途中で終了した                                     |
| `TypeError`         | `files` に、ウィンドウから受け取ったハンドルではない値がある。`File` も該当する  |
| `NotSupportedError` | ページをブラウザで開いている。先に [`isInWindow()`](api/page.md) で確認する      |

[テスト](testing.md)でヘルパーにファイルを渡すには、`open()` の `files` を指定してアプリを開きます。`app.choose()` で選択したファイルは、ヘルパーには渡せません。

## ヘルパーにも署名する

[`--sign`](signing.md) を付けると、アプリと一緒にヘルパーにも署名します。追加の準備が必要なのは、macOS で Bun のヘルパーを使う場合だけです。配布用に署名したアプリでは、実行中に機械語を生成することが禁止されますが、Bun はこれを行います。そのため、ビルドするたびに、次のように許可（エンタイトルメント）を付けてください。

```xml
<!-- helper/entitlements.plist -->
<plist version="1.0">
  <dict>
    <key>com.apple.security.cs.allow-jit</key>
    <true/>
    <key>com.apple.security.cs.allow-unsigned-executable-memory</key>
    <true/>
  </dict>
</plist>
```

```sh
bun build --compile helper/main.ts --outfile build/helper
codesign --force --sign - --entitlements helper/entitlements.plist build/helper
```

`--sign` は、この仮の署名を実際の証明書の署名に置き換え、付けた許可はそのまま残します。`--sign` を使わずに署名する場合は、アプリより先にヘルパーに署名してください。ヘルパーはウィンドウのプログラムと同じ場所にあり、ファイル名は、そのプログラムの名前の末尾に `-helper` を付けたものです。
