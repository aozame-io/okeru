# Rust で関数を書く

Rust で書いた関数を、ページから普通の関数のように呼び出せます。反対に、Rust からページの関数を呼び出すこともできます。

TypeScript では遅い処理や、Web ではできない処理に使います。関数は、アプリに同梱する独立したプログラム（[ヘルパー](helper.md)）として動きます。okeru がページと一緒にビルドするので、開発に使うパソコンには Rust 1.88 以降が必要です（[rustup.rs](https://rustup.rs)）。アプリのユーザーは、何もインストールする必要がありません。

Go など Rust 以外の言語を使う場合や、ビルド済みのプログラムがある場合は、[独自のネイティブ処理を追加する](helper.md)を参照してください。

## 使い始める

`package.json` と同じ場所に `helper` フォルダーを作り、次の 2 つのファイルを置きます。

```toml
# helper/Cargo.toml
[package]
name = "helper"
version = "0.1.0"
edition = "2024"

[dependencies]
# It comes with @okeru/webview
okeru = { path = "../node_modules/@okeru/webview/rust" }
```

```rust
// helper/src/main.rs
use okeru::{File, Result};

/// How many lines a file has.
#[okeru::function]
fn count_lines(file: File, empty: bool) -> Result<usize> {
    let text = std::fs::read_to_string(file)?;
    Ok(text.lines().filter(|line| empty || !line.is_empty()).count())
}

fn main() {
    okeru::run();
}
```

設定ファイルに、フォルダーの名前を書きます。この設定は最初の 1 回だけで、フォルダーの名前は自由に決められます。

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: { id: 'io.example.app', helper: 'helper' },
});
```

これで、ページから呼び出せます。

```ts
import { countLines } from '@okeru/helper';

// TypeScript does not know this function yet
declare function showOpenFilePicker(): Promise<FileSystemFileHandle[]>;

const [file] = await showOpenFilePicker();
const lines = await countLines(file, false);
```

Rust の `count_lines` は、ページでは `countLines` という名前になります。型とコメントも引き継がれます。このあと書くのは、Rust の関数と、それを呼び出すコードだけです。`bunx @okeru/webview dev` を実行している間は、Rust のファイルを保存するたびに、ページ側の型とエディターの入力補完も更新されます。

`@okeru/helper` をインストールする必要はありません。okeru がヘルパーをビルドするときに `node_modules` の中へ出力するので、ソースコードのフォルダーに生成されたコードは入りません。Rust のビルドで `helper/target` ができるため、`.gitignore` に `target` を追加してください。`Cargo.lock` はコミットしておくと、どのパソコンでも同じバージョンの依存クレートでビルドできます。

## ビルドと開発

| コマンド                     | 動作                                                                                                                                      |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `bunx @okeru/webview dev`    | ヘルパーをビルドして、ウィンドウを開く。Rust のファイルを保存すると、新しいヘルパーに入れ替わる。ビルドエラーは、ページに重ねて表示される |
| `bunx vite build`            | [`vite.config.ts` に `webview()`](api/config.md#vite-で使う) があれば、ヘルパー、ページ、アプリをまとめてビルドする                       |
| `bunx @okeru/webview helper` | ヘルパーをビルドして、`@okeru/helper` を出力する。エディターがまだ型を認識していないときや、Vite 以外のツールでページをビルドする前に使う |

開発中にページが再読み込みされるのは、関数か型が変わったときと、ビルドエラーが直ったときだけです。ヘルパーがメモリーに持っていたデータは、入れ替わるたびに消えます。

ページの呼び出し方が Rust の関数と合わないと、エディターにエラーが表示され、ビルドはエラーで止まります。開発中に Rust の関数の型を変えたときは、`okeru-webview dev` が、合わなくなった場所をターミナルにも表示します。型の検査には、アプリに `tsc` か `vue-tsc` があればそれを使い、なければ `bun check` を使います。対象は、`@okeru/helper` をインポートしているファイルだけです。`tsconfig.json` がない場合は検査しません。Svelte のファイルは対象外なので、`svelte-check` で検査してください。

## 受け渡しできる値

| Rust                              | TypeScript                                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `String`、`bool`                  | `string`、`boolean`                                                                                           |
| 64 ビットまでの整数、`f32`、`f64` | `number`。2<sup>53</sup> を超える整数は正確に表せない。Rust の `NaN` は `null` になる                         |
| `Option<T>`                       | `T \| null`                                                                                                   |
| `Vec<T>`、`HashMap<String, T>`    | `Array<T>`、オブジェクト                                                                                      |
| `okeru::Bytes`                    | `Uint8Array`。文字列に変換せず、そのまま送る                                                                  |
| `okeru::File`                     | [ファイル選択ダイアログ](files.md)などで受け取ったハンドル。Rust ではパスになる。ページから Rust にだけ渡せる |
| `okeru::Stream`                   | `ReadableStream`                                                                                              |
| `Result<T>`                       | `T`。Rust のエラーは、同じメッセージの `Error` になる                                                         |

独自の構造体や列挙型には、`#[okeru::value]` を付けます。

```rust
#[okeru::value]
struct Picture {
    file_name: String,
    data: okeru::Bytes,
}
```

ページでの型は `{ fileName: string; data: Uint8Array }` です。

### 値を検査する

型は、エディターに表示されるだけではありません。値が Rust に届いたときにも、1 つずつ検査します。通信やファイルから受け取ったデータが、違う型のまま Rust の関数に渡ることはありません。たとえば、`u32` に対する `1.5` や `-1`、数値の代わりの文字列、足りない項目は、どれもページ側でエラーになります。エラーには引数の名前が入り、Rust の関数は呼び出されません。`NaN` と `Infinity` は、数値の型が何であっても、送る前にエラーになります。ページの関数が Rust に返す値も、同じように検査します。

幅の上限のような、アプリ独自の条件は、専用の型を作って `try_from` で検査します。

```rust
/// From 1 to 8192 pixels.
#[okeru::value]
#[serde(try_from = "u32")]
struct Width(u32);

impl TryFrom<u32> for Width {
    type Error = String;
    fn try_from(width: u32) -> Result<Self, String> {
        match width {
            1..=8192 => Ok(Self(width)),
            _ => Err(format!("{width} is not from 1 to 8192")),
        }
    }
}

#[okeru::function]
fn resize(picture: Picture, width: Width) -> Picture {
    // width.0 is from 1 to 8192
    todo!()
}
```

この例で `resize(picture, 9000)` を呼び出すと、エラーのメッセージは `` `width` does not fit: 9000 is not from 1 to 8192 `` になります。TypeScript での `Width` は、コメントが付いた `number` です。文字列の条件も、同じ方法で検査できます。`Width` のような型は、構造体の項目や `Vec` の要素にも使えます。

## 少しずつ受け渡す

メモリーに収まらない大きなデータや、時間をかけて届くデータには、`Stream` を使います。受け取る側が読み取るまで、送る側は待ちます。

```rust
use okeru::{Bytes, Stream};

#[okeru::value]
enum Step {
    Read { percent: u32 },
    Done { name: String },
}

/// Tells how far it is.
#[okeru::function]
fn import_all(name: String) -> Stream<Step> {
    Stream::new(move |steps| {
        for percent in 0..100 {
            steps.send(Step::Read { percent })?;
        }
        steps.send(Step::Done { name })
    })
}

/// Reads what the page sends, and sends it back in capital letters.
#[okeru::function]
fn upper(text: Stream) -> Stream {
    Stream::new(move |into| {
        for piece in text {
            into.send(Bytes::from(piece?.to_ascii_uppercase()))?;
        }
        Ok(())
    })
}
```

型を指定しない `Stream` は、バイト列のストリームです。`std::io` とも組み合わせられます。`Stream::read_from(file)` でファイルを送信でき、ページから受け取ったストリームは `Read`、`Stream::new` で渡される書き込み先は `Write` として使えます。

ページでは、渡すストリームも受け取るストリームも、Web 標準の `ReadableStream` です。

```ts
import { upper } from '@okeru/helper';

const response = await fetch('/long.txt');
if (response.body !== null) {
  const text = await upper(response.body);
  console.log(await new Response(text).text());
}
```

## 途中で止める

どの関数も、最後の引数に `{ signal }` の形で `AbortSignal` を渡せます。

```ts
import { countLines } from '@okeru/helper';

declare const file: FileSystemFileHandle;

const stop = new AbortController();
document.querySelector('#stop')?.addEventListener('click', () => {
  stop.abort();
});
const lines = await countLines(file, true, { signal: stop.signal });
```

中止すると、ページ側の呼び出しは `AbortError` ですぐに失敗しますが、Rust の処理は続きます。関数がすでにストリームを返している場合は、呼び出しではなく、そのストリームが同じエラーで終わります。Rust の処理も止めるには、`Page` を引数に加え、時間のかかる処理の途中で `is_stopped()` を確認します。`true` なら、処理を終えてください。この引数は okeru が渡すので、ページからは指定しません。

```rust
#[okeru::function]
fn search(word: String, page: okeru::Page) -> Vec<String> {
    let mut found = vec![];
    for number in 0..1_000_000 {
        if page.is_stopped() {
            break;
        }
        if number.to_string().contains(&word) {
            found.push(number.to_string());
        }
    }
    found
}
```

ページを閉じたときや再読み込みしたときも、`is_stopped()` は `true` になります。

## React、Vue、Svelte で表示する

Rust の関数は、ページから見ると `Promise` を返す普通の関数です。そのため、使い慣れたライブラリにそのまま渡せます。TanStack Query では次のように書きます。

```tsx
import { search } from '@okeru/helper';
import { useQuery } from '@tanstack/react-query';

function Found({ word }: { word: string }) {
  const { data, error } = useQuery({
    queryKey: ['search', word],
    queryFn: ({ signal }) => search(word, { signal }),
  });
  return <p>{error?.message ?? data?.length}</p>;
}
```

SWR にも同じように渡せます。

こうしたライブラリを使わない場合は、`createTask()` で状態を管理できます。新しい呼び出しを始めると前の呼び出しを中止するので、古い結果が新しい結果を上書きすることはありません。

```tsx
import { search } from '@okeru/helper';
import { createTask } from '@okeru/webview/page';
import { useEffect, useState, useSyncExternalStore } from 'react';

function Found({ word }: { word: string }) {
  const [task] = useState(() => createTask((signal, text: string) => search(text, { signal })));
  const { value, error, isRunning } = useSyncExternalStore(task.subscribe, task.get);
  useEffect(() => {
    task.run(word);
    return task.stop;
  }, [task, word]);
  return <p>{isRunning ? '…' : (error?.message ?? value?.length)}</p>;
}
```

状態は `{ isRunning, value, error }` です。次の呼び出しの実行中も、`value` には前の結果が残ります。

Svelte では、`createTask()` の戻り値をそのままストアとして使えるので、`$task.value` と書くだけです。Vue では、`task.subscribe()` で受け取った状態を `shallowRef` に入れます。

関数が `Stream` を返す場合、`value` は最後に届いた値になります。進み具合の表示に向いています。届いた値がすべて必要なときは、ストリームを直接読み取ってください。

## Rust からページを呼び出す

Rust から呼び出したい関数を、Rust のコードで宣言します。関数の中身は、ページ側に書きます。`#[okeru::page]` を付け、本体の代わりに `;` を書きます。

```rust
use okeru::{File, Page, Result};

/// The page asks the person.
#[okeru::page]
fn confirm(question: String) -> bool;

#[okeru::function]
fn empty_file(file: File, page: Page) -> Result<()> {
    if confirm(&page, "Really?".into())? {
        std::fs::write(&file, "")?;
    }
    Ok(())
}
```

呼び出すときは、最初の引数に `Page` を渡します。`Page` は、Rust を呼び出したページを表します。

ページでは、`confirm` が呼び出されたときの処理を、名前の先頭に `on` を付けた `onConfirm()` で登録します。

```ts
import { onConfirm } from '@okeru/helper';

const end = onConfirm((question) => window.confirm(question));
```

- Rust から呼び出せるのは、このように宣言した関数だけです。ページのほかの関数は呼び出せません
- 呼び出しは、Rust を呼び出したウィンドウにだけ届きます。`Page` を保持しておけば、別のスレッドからでも、あとで同じウィンドウを呼び出せます
- ページが処理を登録していない場合、処理が例外を投げた場合、ページがなくなった場合は、Rust 側でエラーになります。なくなったページを待ち続けることはありません
- `onConfirm()` は、登録を解除する関数を返します。複数の場所で登録した場合は、最後に登録した処理だけを実行し、その戻り値を Rust に返します
- ただし、戻り値がなく、引数にストリームも含まない関数は、ページへの通知として扱います。この場合は、登録したすべての処理を実行するので、画面の複数の部品でそれぞれ受け取れます
- 再読み込みしたページは、別のページとして扱います。再読み込み前の `Page` は、再読み込みのあとも使えません

## ページの Rust からヘルパーを呼び出す

[ページ用に Rust で書いたコード](../pwa/rust.md)からも、TypeScript を介さずにヘルパーを直接呼び出せます。ヘルパーからページの Rust を呼び出すこともできます。ページ側のクレートの依存関係にも `okeru` を追加し、フィーチャー `page` を有効にしてください。

```toml
# search/Cargo.toml
[dependencies]
okeru = { path = "../node_modules/@okeru/webview/rust", features = ["page"] }
wasm-bindgen = "0.2"
web-sys = { version = "0.3", features = ["Navigator", "Window"] }
```

```rust
// search/src/lib.rs
use okeru::{File, Result};

/// That of the helper, as it is written there.
#[okeru::helper]
fn count_lines(file: File, empty: bool) -> usize;

/// The helper asks this one with `language(&page)`.
#[okeru::function]
fn language() -> Option<String> {
    web_sys::window()?.navigator().language()
}

pub async fn all_lines(files: Vec<File>) -> Result<usize> {
    let mut all = 0;
    for file in files {
        all += count_lines(file, true).await?;
    }
    Ok(all)
}
```

- 呼び出したいヘルパーの関数を、`#[okeru::helper]` を付けて宣言します。本体の代わりに `;` を書きます。呼び出しは非同期で、結果は `Result` になります
- ヘルパーから呼び出す関数には、`#[okeru::function]` を付けます。ヘルパー側では、同じ関数を `#[okeru::page]` を付けて宣言します。`async` も使えます。`onConfirm()` のような登録は要りません
- `Bytes`、`Stream` と、`#[okeru::value]` を付けた型は、どちらの方向にも渡せます。`File` は、ページからヘルパーにだけ渡せます。ハンドルの `JsValue` から `File::from(handle)` で作ります
- `Stream` は `while let Some(piece) = stream.next().await` で読み取ります。作るときは `Stream::new(async move |into| { into.send(piece).await })` と書きます
- 結果を待っている Future を破棄すると、呼び出しを中止したことがヘルパーに伝わり、`is_stopped()` が `true` になります
- 関数の名前、引数の数、型がページ側とヘルパー側で一致しないと、ビルドはエラーで止まります。両方で使う独自の型は、共通のクレートにまとめ、それぞれの `Cargo.toml` からパスで参照することをおすすめします
- ヘルパーを呼び出せるのはページからだけで、`Worker` からは呼び出せません。ブラウザで開いた場合は、ヘルパーの呼び出しだけがエラーになります。ほかの処理は動くので、同じクレートを PWA でも使えます

## ヘルパーの動作

- 呼び出しごとに別のスレッドで動くので、時間のかかる処理があっても、ほかの呼び出しは進みます
- アプリのすべてのウィンドウが、同じヘルパーを使います。いずれかのページが最初に使ったときに起動し、アプリが終了するまで動き続けます。ただし、Windows でアプリをもう一度起動した場合は、ヘルパーも別に起動します
- 関数がパニックを起こしても、失敗するのはその呼び出しだけです。ヘルパーが終了した場合は、結果を待っていた呼び出しがすべて `InvalidStateError` で失敗し、次の呼び出しで起動し直します
- `println!` の出力は、`okeru-webview dev` のターミナルに表示されます。ページとの通信には影響しません

## 安全に使うために

ヘルパーを呼び出せるのは、このアプリだけです。iframe で表示したほかのサイトのページからは呼び出せません。また、ページがファイルのパスを指定することもできません。`File` として渡せるのは、ユーザーが選択したファイルか、[アプリがアクセスできるファイル](disk.md)だけです。

一方、ヘルパーは**ユーザーがパソコンでできることを、すべて実行できます**。ページに不具合があると、意図しない呼び出しが起きることもあります。1 つの関数には 1 つの処理だけを割り当て、任意のコマンドを実行する関数は作らないでください。ファイルは、パスの `String` ではなく `File` で受け取ってください。

## 処理速度

4 コアの Linux で、すべてのバイトを合計する処理を測定した結果です。実際の時間はパソコンによって変わりますが、2 つの方法の速さの比は、おおむね同じです。

| 渡すデータ | ヘルパーの Rust | ページの WebAssembly（Rust） |
| ---------- | --------------- | ---------------------------- |
| 1 MB       | 5 ミリ秒        | 1 ミリ秒未満                 |
| 10 MB      | 22 ミリ秒       | 4 ミリ秒                     |
| 64 MB      | 132 ミリ秒      | 37 ミリ秒                    |

小さな値を渡して結果を受け取るまでの時間は、ヘルパーでは 0.35 ミリ秒です。WebAssembly では、その 1000 分の 1 もかかりません。このため、次のように使い分けます。

- **[WebAssembly](../pwa/rust.md)**: ページがすでに持っているデータの処理や、小さな処理を何度も呼び出す場合。ブラウザでも動きます
- **ヘルパー**: ファイル、ほかのプログラム、機器、OS のライブラリを使う処理や、多くのコアを使う長い処理。データの代わりに `File` を渡すと、ヘルパーがファイルを直接読み取るので、ページを経由せずに済みます
