# 最初のアプリ

小さなメモアプリを作り、専用のウィンドウで開いて、インストーラーを作成します。所要時間は数分です。[Bun](https://bun.sh) が必要です。[npm でも進められます](install.md#npm-を使う場合)。

## 1. Web アプリを作成する

```sh
bun create vite notes --template vanilla-ts
cd notes
bun install
bun add -d @okeru/webview@alpha
```

最後のコマンドに `@alpha` などのタグが付いている場合は、付けたまま実行してください。このガイドは、そのタグで入るバージョンを説明しています。タグを外すと最新の正式版が入り、このガイドの機能の一部は使えません。

## 2. 名前とアイコンを設定する

アイコンの画像（`icon.svg`、または 1024x1024 の `icon.png`）を `public` に置きます。画像がまだなければ、プロジェクトに最初から入っている画像を使います。

```sh
cp public/favicon.svg public/icon.svg
```

`index.html` の `<title>` には、アプリの名前を書きます。

```html
<title>Notes</title>
```

設定はこれだけです。[`@okeru/pwa`](../pwa/first-app.md) と同じ方法なので、両方で使えます。マニフェストは、[ほかの設定も行う場合](install.md#ビルドの条件)にだけ必要です。

## 3. ページを作成する

`src/main.ts` を次の内容に置き換えます。

```ts
// src/main.ts
const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = '<form><input name="note" placeholder="A note" /></form><ul></ul>';
const input = app.querySelector('input')!;
const list = app.querySelector('ul')!;

const notes: string[] = JSON.parse(localStorage.getItem('notes') ?? '[]');
function show(): void {
  const lines = notes.map((note) => {
    const line = document.createElement('li');
    line.textContent = note;
    return line;
  });
  list.replaceChildren(...lines);
  document.title = `${notes.length} notes`;
}
show();

app.querySelector('form')!.addEventListener('submit', (event) => {
  event.preventDefault();
  notes.push(input.value);
  localStorage.setItem('notes', JSON.stringify(notes));
  input.value = '';
  show();
});
```

コードは通常の Web ページと同じです。`document.title` の値がウィンドウのタイトルになります。

次のコマンドを実行すると、作成中のページを確認できます。

```sh
bunx @okeru/webview dev --id io.example.notes
```

ページが専用のウィンドウで開き、ファイルを保存するたびに[変更が反映されます](developing.md)。

## 4. 専用のウィンドウで開く

```sh
bun run build
bunx @okeru/webview --id io.example.notes
```

`native` に出力されたアプリを開きます。macOS では `Notes.app`、Windows では `notes.exe`、Linux では実行ファイルの `notes` です。メモを入力して Enter を押し、ウィンドウを閉じてください。もう一度アプリを開くと、メモが残っており、ウィンドウも閉じたときと同じ位置に表示されます。

ページを変更したら、2 つのコマンドをもう一度実行します。`native` の内容は毎回作り直されます。

> [!IMPORTANT]
> ページからの外部への通信は、既定ではすべて止まります。API を呼び出すアプリや、フォント、スクリプト、画像をほかのサイトから読み込むアプリでは、接続先を [`connect`](connect.md) に指定してください。

## 5. インストーラーを作成する

```sh
bunx @okeru/webview installer native
```

Windows では [NSIS](https://nsis.sourceforge.io) 3 が必要です。OS に応じて、`.dmg`、`-setup.exe`、`.deb` のいずれかが `release` に出力されます。

[署名](signing.md)していないアプリをほかの人が macOS や Windows で開くと、警告が表示されるか、開くことができません。

次は、[ファイルの読み書き](files.md)、[メニュー](menus.md)、[アプリのテスト](testing.md)に進んでください。
