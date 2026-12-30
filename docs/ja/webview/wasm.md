# WebAssembly と Worker

okeru が受け持つのは、ファイル・メニュー・通知といった、ウィンドウの外とのやり取りだけです。アプリの中身は TypeScript で書き、それでは遅い処理に WebAssembly を使います。どちらも通常の Web ページと同じように動き、権限の指定は要りません。

```ts
const { instance } = await WebAssembly.instantiateStreaming(fetch('/search.wasm'));
```

Rust の場合は、この読み込みも不要です。okeru が[アプリと一緒にビルド](../pwa/rust.md)し、ページからは型の付いた関数としてインポートできます。

- 時間のかかる処理は `Worker` で実行すると、その間もウィンドウを操作できます。`@okeru/webview/page` の関数はページでしか使えないため、ファイルはページで読み込み、その内容を Worker に渡してください
- メモリーを共有しなくても、複数の Worker で処理を分担できます。Worker ごとに、別のファイルや、ファイルの別の部分を渡します
- Content Security Policy を設定している場合、WebAssembly には `script-src 'self' 'wasm-unsafe-eval'` が必要です

## 複数スレッドでのメモリーの共有

Emscripten の `-pthread` や Rust の `wasm-bindgen-rayon` でビルドした WebAssembly は、1 つのメモリーを複数の Worker で共有します。これに必要な `SharedArrayBuffer` を使うには、アプリの作成時に権限を指定します。

```sh
bunx @okeru/webview dist --id io.example.app --allow threads
```

- 使えるかどうかは、`crossOriginIsolated` ではなく `typeof SharedArrayBuffer === 'function'` で確認してください。macOS と Linux では、`crossOriginIsolated` は `false` のままです。`crossOriginIsolated` を確認するライブラリは、1 スレッドで動くことがあります
- Windows では、ほかのサイトのページを `<iframe>` に表示できなくなります。表示できるのは、そのページが `Cross-Origin-Embedder-Policy` で許可している場合だけです。ほかのサイトの画像は、Cookie を送らずに取得します
- macOS では、Apple が公開していない WebKit の設定を使っています。macOS 15 で動作を確認していますが、将来使えなくなる場合に備えて、1 スレッドでも処理できるようにしておいてください
- ブラウザで使うには、サーバーが `Cross-Origin-Opener-Policy` と `Cross-Origin-Embedder-Policy` のヘッダーを送る必要があります
