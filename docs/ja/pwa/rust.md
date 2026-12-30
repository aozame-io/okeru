# ページで Rust を使う

TypeScript では遅い処理を、Rust の関数として書けます。okeru がアプリと一緒に WebAssembly にビルドし、ページからは普通の関数と同じように呼び出せます。

開発に使うパソコンには Rust が必要です（[rustup.rs](https://rustup.rs)）。アプリのユーザーは、何もインストールする必要がありません。

## 使い始める

`package.json` と同じ場所にフォルダー（ここでは `search`）を作り、次の 2 つのファイルを置きます。

```toml
# search/Cargo.toml
[package]
name = "search"
version = "0.1.0"
edition = "2024"

[lib]
crate-type = ["cdylib"]

[dependencies]
wasm-bindgen = "0.2"
```

```rust
// search/src/lib.rs
use wasm_bindgen::prelude::*;

/// How many lines have the word in them.
#[wasm_bindgen(js_name = countLines)]
pub fn count_lines(text: &str, word: &str) -> u32 {
    text.lines().filter(|line| line.contains(word)).count() as u32
}
```

設定ファイルにフォルダーを指定します。`pwa` と `webview` で共通の設定なので、どちらかの中ではなく、この 2 つと同じ階層に書きます。この設定は最初の 1 回だけで、フォルダーの名前は自由に決められます。

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/pwa/config';

export default defineConfig({
  wasm: ['search'],
});
```

これで、ページから呼び出せます。

```ts
import { countLines } from '@okeru/wasm/search';

const count = countLines('one\ntwo\none more', 'one');
```

このあと書くのは、Rust の関数と、それを呼び出すコードだけです。`bunx vite` を実行している間は、Rust のファイルを保存するたびに、ページ側の型とエディターの入力補完も更新されます。

読み込みや初期化のコードは要りません。WebAssembly の準備ができるまで、`import` が待ちます。`@okeru/wasm` をインストールする必要もありません。okeru が Rust をビルドするときに、型と、Rust のコードに書いたコメントを付けて `node_modules` の中へ出力するので、ソースコードのフォルダーに生成されたコードは入りません。Rust のビルド結果は `search/target` に入るので、`.gitignore` に `target` を追加してください。`Cargo.lock` はコミットしておくと、どのパソコンでも同じバージョンの依存クレートでビルドできます。

受け渡しできるのは、[wasm-bindgen が対応している型](https://wasm-bindgen.github.io/wasm-bindgen/reference/types.html)です。数値、文字列、`Uint8Array`（Rust では `&[u8]` と `Vec<u8>`）のほか、自分で定義した構造体をクラスとして渡したり、非同期関数を呼び出したりできます。

## 値を検査する

ページの呼び出し方が Rust の関数と合わないと、エディターにエラーが表示され、ビルドはエラーで止まります。開発中に Rust の関数の型を変えたときは、Vite の開発サーバーが、合わなくなった場所をターミナルにも表示します。

通信やファイルから受け取ったデータの中身は、TypeScript では確かめられません。そこで okeru が、Rust に渡す前にすべての引数を検査します。この検査は、公開用にビルドしたアプリでも動きます。たとえば、`u32` に対する `-1`、`1.5`、`NaN`、文字列や、`u8` に対する `256` は、どれもエラーになります。エラーのメッセージは `` `radius` does not fit: invalid value: integer `-1`, expected u32 `` のように、引数の名前を示します。`JsValue` は何でも受け取る型なので、検査しません。

検査にかかる時間は、数値 1 つなら数ナノ秒、100 万個の数値が入った `Array` で約 5 ミリ秒です。`Vec<u32>` のようなリストには、`Uint32Array` を渡すほうが速くなります。

アプリ独自の条件は、関数の中で検査します。次の例では、画像をぼかす半径を 1 から 100 までに制限しています。`Err` を返すと、ページでは `Error` が投げられます。

```rust
/// Makes a picture softer.
#[wasm_bindgen]
pub fn blur(radius: u32) -> Result<u32, JsError> {
    if !(1..=100).contains(&radius) {
        return Err(JsError::new("the radius is from 1 to 100"));
    }
    Ok(radius)
}
```

## ビルドと開発

Rust のビルドは、[Vite のプラグイン](install.md)が自動で行います。`@okeru/webview` の [`webview()`](../webview/api/config.md#vite-で使う) も同じです。両方を使っていても、Rust のビルドは 1 回だけです。

| コマンド          | 内容                                                                                                                                                     |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bunx vite`       | Rust をビルドしてから、開発サーバーを起動する。Rust のファイルを保存すると、ビルドし直してページを再読み込みする。ビルドエラーは、ページに重ねて表示する |
| `bunx vite build` | Rust を最適化してビルドし、続けてページをビルドする。ページの呼び出し方が Rust の関数と合わなければ中止する                                              |
| `bunx okeru wasm` | Rust だけをビルドする。プラグインを使わないビルドの前に実行する。例: `bunx okeru wasm && bunx next build`                                                |

- 最初のビルドだけは、通常より数分長くかかります。クレートで使っている `wasm-bindgen` と同じバージョンのコマンドを、先にビルドするためです。コマンドは `~/.cargo/okeru` に保存し、ほかのアプリでも使います
- 型の検査には、アプリに `tsc` か `vue-tsc` があればそれを、なければ `bun check` を使います。検査するのは `@okeru/wasm` をインポートしているファイルだけで、`tsconfig.json` がなければ検査しません。Svelte のファイルは対象外なので、`svelte-check` を実行してください
- `Cargo.toml` でパスを指定すれば、ほかのクレートも使えます。たとえば、ページと[ヘルパー](../webview/rust.md)で同じクレートを共有できます。開発中は、そのクレートの変更も反映します
- Vite、Next.js（`output: 'export'`）、SvelteKit で動作を確認しています。サーバーでレンダリングするページでもインポートできますが、関数はブラウザでだけ呼び出してください

## Worker で使う

時間のかかる処理を `Worker` で実行すると、その間もページを操作できます。インポートの方法は同じです。

```ts
// count.ts
import { countLines } from '@okeru/wasm/search';

addEventListener('message', ({ data }: MessageEvent<string>) => {
  postMessage(countLines(data, 'one'));
});
```

```ts
const worker = new Worker(new URL('count.ts', import.meta.url), { type: 'module' });
worker.addEventListener('message', ({ data }: MessageEvent<number>) => {
  console.log(data);
});
worker.postMessage('one\ntwo');
```

WebAssembly の準備ができる前に送ったメッセージも、失われずに届きます。メモリーは Worker ごとに別々です。

非同期でない関数は、`Promise` ではなく値をそのまま返します。そのため、React、Vue、Svelte のコンポーネントでは、レンダリングの中で直接呼び出せます。非同期関数や Worker の結果、ストリームのように、あとから届くものを表示するときは、[`createTask()`](api/page.md) で状態を管理できます。

## アプリ全体を Rust で書く

[Leptos](https://leptos.dev) などのフレームワークを使うと、ページの表示も Rust で書けます。`Cargo.toml` の `[lib]` を省略して `src/main.rs` を作り、`index.html` からは次のようにインポートするだけです（フォルダーが `ui` の場合）。

```html
<script type="module">
  import '@okeru/wasm/ui';
</script>
```

サンプルの [photo](https://github.com/aozame-io/okeru/tree/main/examples/photo) は、この方法で作っています。

## 注意点

- ビルドした WebAssembly は、アプリのほかのファイルと同じように、オフラインでも使えます。ファイルが 5 MB を超える場合は、[`needs` に指定](big-files.md)してください
- Content Security Policy を設定している場合は、`script-src 'self' 'wasm-unsafe-eval'` が必要です
- ページの Rust でできるのは、ページでできることだけです。パソコンのファイルやプログラム、機器を扱うには、`@okeru/webview` の[ヘルパー](../webview/rust.md)を使います。ヘルパーは、ページの外で動くプログラムです
