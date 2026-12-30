# ほかのアプリへの貼り付け

定型文アプリやクリップボード管理アプリのように、ユーザーが選んだものを、直前に使っていたアプリに貼り付ける機能です。

```ts
import { pasteIntoOtherApp } from '@okeru/webview/page';

const isPasted = await pasteIntoOtherApp('Thank you for your message.');
if (!isPasted) alert('It is copied. Paste it with Ctrl+V, or ⌘V on a Mac.');
```

この機能を使うには、アプリの作成時に権限を指定します。

```sh
bunx @okeru/webview --id io.example.app --allow paste
```

- 直前に使っていたアプリに切り替えて、カーソルの位置に貼り付けます。[グローバルショートカット](shortcuts.md)から呼び出した場合など、自分のアプリが前面にないときは、ユーザーが使っているアプリにそのまま貼り付けます
- 貼り付けにはクリップボードを使うため、それまでの内容は、渡したテキストに置き換わります。`false` が返ったときもテキストはクリップボードに入っているので、ユーザーが自分で貼り付けられます
- `true` は、貼り付けのキー操作を送ったことを表します。貼り付け先のアプリに実際に貼り付けられたかどうかは、どの OS でも確認できません
- ページからほかのキーを送ることはできません。貼り付け先がどのアプリかも、ページには渡りません
- 貼り付けの途中でユーザーが別のアプリに切り替えた場合は、どこにも貼り付けずに `false` を返します
- 貼り付けは1つずつ行います。前の貼り付けが終わる前に呼び出すと、コピーもせずに `false` を返します。テキストをクリップボードに入れられなかったときも貼り付けないので、クリップボードに元からあった内容がほかのアプリに貼り付けられることはありません
- テキストに含まれる制御文字は、改行とタブを除いて取り除きます。ターミナルでは、制御文字が命令として扱われることがあるためです。自分でクリップボードに書き込んだ内容からは取り除きません。また、ターミナルでは改行でコマンドが実行されることがあります。ほかの人が書いたテキストは、内容を確かめてから貼り付けてください

## ショートカットで呼び出す定型文

```ts
import { hideWindow, pasteIntoOtherApp, setShortcuts, showWindow } from '@okeru/webview/page';

await setShortcuts({ 'CmdOrCtrl+Shift+Space': showWindow });

async function choose(phrase: string) {
  await hideWindow();
  await pasteIntoOtherApp(phrase);
}
```

`--allow paste` と `--allow shortcuts` のほかに、`hideWindow()` のための `--allow tray` が必要です。`hideWindow()` を呼び出さない場合、ウィンドウは貼り付け先のアプリの後ろに残ります。

## 画像と書式付きテキスト

通常の Web ページと同じように、クリックやキー操作の直後にクリップボードに書き込んでから、`pasteIntoOtherApp()` を引数なしで呼び出します。書式付きテキストの場合は、`text/html` と `text/plain` の両方を渡します。

```ts
import { pasteIntoOtherApp } from '@okeru/webview/page';

async function pastePicture(picture: Blob) {
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })]);
  await pasteIntoOtherApp();
}
```

## macOS で許可を求める

macOS では、ユーザーがシステム設定で許可するまで、ほかのアプリに貼り付けられません。必要な理由をアプリの画面で説明してから、許可を求めてください。

```ts
import { askToPaste, mayPaste } from '@okeru/webview/page';

async function setUp(question: HTMLElement, button: HTMLButtonElement) {
  const look = async () => {
    question.hidden = await mayPaste();
  };
  button.onclick = () => askToPaste();
  addEventListener('focus', look); // The person comes back from the settings
  await look();
}
```

`askToPaste()` は、macOS のバージョンに合った方法で許可を求め、その時点で許可されているかどうかを返します。アプリ側でバージョンを調べる必要はありません。

| macOS       | 表示されるもの                                     | ユーザーの操作                                                                                                                                                                                                                             |
| ----------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 27.3 以降   | システム設定の**システムとアプリの保護の上書き**   | **＋**をクリックしてこのアプリを追加し、すべてのアプリへの貼り付けを許可するか、**アプリを選択**で貼り付け先のアプリを限定します。すべてのアプリを許可する場合は、Mac 全体を制御できるという警告が表示され、パスワードの入力を求められます |
| 27.3 より前 | システム設定を開くボタンが付いた、macOS の確認画面 | システム設定の**アクセシビリティ**で、このアプリをオンにします                                                                                                                                                                             |

**アプリを選択**で許可した場合も、`mayPaste()` は `true` を返します。ただし、ユーザーが選んでいないアプリに貼り付けようとすると、`pasteIntoOtherApp()` は `false` を返します。選んだアプリでも、初めて貼り付けるときなどに macOS の確認画面が表示されることがあり、ユーザーが許可するまでは `false` を返します。

Windows と、X11 を使う Linux では許可が必要ないため、`askToPaste()` と `mayPaste()` は `true` を返します。Wayland とブラウザでは `false` を返します。

## 設定画面の横に出る案内

ユーザーがシステム設定を開いている間、設定のウィンドウを枠で囲み、その横にアプリの名前とアイコン、操作の手順を表示します。手順は macOS のバージョンに合わせて、日本語、英語、中国語のいずれかで表示し、[ほかの言語も追加](languages.md#ウィンドウの文章)できます。案内は設定のウィンドウと一緒に動きます。クリックを妨げたり、設定の内容を隠したりすることはなく、許可されると自動で消えます。

```ts
import { askToPaste } from '@okeru/webview/page';

await askToPaste({ color: '#0b57d0', text: 'Memo pastes the phrase that you choose.' });
```

- `color`: 枠と案内の色。`#rrggbb` の形式で指定します。省略すると赤になります
- `text`: 許可が必要な理由。手順の前に表示します。300 文字まで指定できます
- `askToPaste(false)` とすると、枠も手順も表示しません

枠で囲むのはウィンドウ全体で、スイッチだけを囲むことはできません。macOS がスイッチの位置を教えるのは、すでにこの許可を得ているアプリだけだからです。ウィンドウの横に空きがないときは、枠だけを表示します。macOS 12 以前と、お使いの okeru より後に出た macOS では、手順が異なる可能性があるため、案内を表示しません。

## 制限事項

- **Windows**: 管理者として実行されているアプリには貼り付けられず、`false` を返します。自分のアプリも管理者として実行していれば貼り付けられます
- **Linux**: Wayland にはこの機能を実現する仕組みがないため、`false` を返します。X11 でも、ターミナルには貼り付けられません。貼り付けのキーが異なる（Ctrl+Shift+V）ためで、この場合は `true` が返ります
- **Mac App Store で配布する場合**: この方法で貼り付けるアプリが、Apple の[審査で却下された例](https://developer.apple.com/forums/thread/820594)があります
- **ブラウザ**: 渡したテキストをクリップボードにコピーするだけで、`false` を返します

## 自分のアプリの中への貼り付け

権限は必要ありません。入力欄のカーソルの位置に、テキストを挿入します。文字列を選択している場合は、置き換えます。

```ts
function insert(field: HTMLTextAreaElement, phrase: string) {
  field.setRangeText(phrase, field.selectionStart, field.selectionEnd, 'end');
}
```
