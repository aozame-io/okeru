# エラーのログ

配布したアプリで起きたエラーやクラッシュを、ユーザーのパソコンにあるテキストファイルに記録できます。ユーザーからそのファイルを送ってもらえば、手元で再現できない不具合も調べられます。okeru がログを外部に送信することはありません。

## 有効にする

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: { id: 'io.example.app', errorLog: true },
});
```

コマンドラインでは `--error-log` と指定します。指定しないアプリでは、何も記録しません。

## ユーザーに送ってもらう

`showErrorLog()` を呼び出すと、Finder やエクスプローラーなどで、ログのファイルがある場所を開きます。「問題を報告」のようなメニューやボタンから呼び出し、送り先を案内してください。

```ts
import { showErrorLog } from '@okeru/webview/page';

const button = document.querySelector<HTMLButtonElement>('#report')!;
const guide = document.querySelector<HTMLElement>('#guide')!;

button.addEventListener('click', async () => {
  const isShown = await showErrorLog();
  guide.textContent = isShown
    ? 'Please send errors.log, which is shown now, to support@example.com.'
    : 'No errors have been recorded.';
});
```

ログがまだないときは、何も開かずに `false` を返します。ブラウザでも `false` です。`errorLog` を指定していないアプリでは、`NotAllowedError` で失敗します。

アプリが起動しないときは、次の場所にあるログのファイルを、ユーザーに送ってもらってください。`io.example.app` の部分は、アプリの `id` です。

| OS      | ログの場所                                                |
| ------- | --------------------------------------------------------- |
| macOS   | `~/Library/Application Support/io.example.app/errors.log` |
| Windows | `%LOCALAPPDATA%\io.example.app\errors.log`                |
| Linux   | `~/.local/share/io.example.app/errors.log`                |

## 記録する内容

| 起きたこと                                                    | 記録する内容                                                                                         |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| ページで、キャッチされないエラーや Promise の失敗が起きた     | エラーの名前とメッセージ、発生した場所（スタックトレース）、`cause` のエラー                         |
| ページが[クラッシュした、または応答しなくなった](recovery.md) | クラッシュと応答なしのどちらが起きたか。応答しなくなった場合は、ユーザーが再読み込みを選択したことも |
| [ヘルパー](helper.md)が異常終了した、または起動しなかった     | 終了コード、または起動できなかった理由。Rust のヘルパーがパニックした場合は、発生した場所も          |
| ウィンドウのプログラムでエラーやパニックが起きた              | エラーのメッセージ。パニックの場合は、発生した場所                                                   |
| アプリが、通常の手順で終了しなかった                          | 通常の手順で終了しなかったこと。次に起動したときに記録する                                           |

どの記録にも、日時（UTC）、アプリのバージョン、OS と WebView のバージョンが付きます。

```text
[2026-12-30T02:21:58Z] An error in the page
  Notes 1.2.3, macOS 27.3 arm64, web view 622.1.2
  TypeError: undefined is not an object (evaluating 'note.title')
    save@/assets/index-B9cUXrZ.js:3:1482
```

ビルドで圧縮したコードでは、場所も圧縮後の行と列になります。元のコードの位置を調べられるように、配布したバージョンごとにソースマップを保管しておいてください。

### キャッチしたエラーを記録する

`try...catch` やフレームワークのエラー処理でキャッチしたエラーは、自動では記録されません。記録するには、Web 標準の [`reportError()`](https://developer.mozilla.org/docs/Web/API/Window/reportError) に渡します。

```ts
try {
  localStorage.setItem('theme', 'dark');
} catch (error) {
  reportError(error);
}
```

反対に、`error` や `unhandledrejection` のイベントで `preventDefault()` を呼び出すと、そのエラーは記録されません。

## 記録しない内容

ユーザーの情報が意図せずログに入らないように、okeru は次のものを記録しません。

- メッセージの中で、二重引用符 `"` に囲まれた部分。`JSON.parse()` などのエラーは、読み取ったデータの一部をこの形で引用するため、`"…"` に置き換える
- URL のドメインと、`?` や `#` から後ろの部分
- ホームフォルダーのパス。ユーザー名が含まれるため、`~` に置き換える
- エラーではない値を `throw` したときの、その値の内容。文字列だけは記録する
- コンソールへの出力と、ヘルパーの出力。ただし、Rust のヘルパーがパニックした場所は記録する
- iframe で表示したほかのサイトのエラー

iframe で表示したほかのサイトから、ログを読み書きすることもできません。

**自分で書いたエラーのメッセージは、上の置き換えを除いて、そのまま記録されます。** パスワードや入力された内容を、メッセージに含めないでください。ファイル名なども、二重引用符で囲んだ部分以外は記録されます。

## サイズと保存期間

- 30 日を過ぎた記録は、アプリの起動時に削除します
- ファイルが 256 KB を超えると、古い記録から削除して半分にします
- 同じエラーは、ページを再読み込みするか閉じるまでの間に、1 回だけ記録します。その間に記録するエラーは、50 種類までです

## 制限

- 通常の手順で終了しなかったという記録は、クラッシュのほかに、ユーザーがタスクマネージャーなどで強制終了した場合にも残ります。Windows では、電源が突然切れた場合にも残ります
- Web Worker の中のエラーは記録されません。Worker の `error` イベントで受け取り、`reportError()` に渡してください
- エラーの詳しい内容を WebView がページに伝えない場合は、`Script error.` とだけ記録されます
- [開発中のウィンドウ](developing.md)でも記録しますが、通常の手順で終了しなかったことは記録しません
