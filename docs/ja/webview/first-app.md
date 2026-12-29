# 最初のアプリ

小さなメモのアプリを作り、自分の窓で開き、インストーラーにします。数分で終わります。

## 1. Web アプリを作る

```sh
npm create vite@latest notes -- --template vanilla-ts
cd notes
npm install
npm install -D @okeru/webview
```

## 2. 名前とアイコンを付ける

512x512 の正方形の PNG を、`icon.png` という名前で `public` に置きます。その隣に、これを `manifest.webmanifest` という名前で置きます。

```json
{
  "name": "Notes",
  "background_color": "#ffffff",
  "icons": [{ "src": "icon.png", "sizes": "512x512", "type": "image/png" }]
}
```

## 3. 画面を書く

`src/main.ts` を、これに置き換えます。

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

ふつうの Web ページです。書いている間は、`npm run dev` でブラウザに出せます。`document.title` は窓の名前になります。

## 4. 自分の窓で開く

```sh
npm run build
npx @okeru/webview dist --id io.example.notes
```

`native` の中のものを開きます。Mac では `Notes.app`、Windows では `notes.exe`、Linux ではプログラムの `notes` です。メモを書いて Enter を押し、窓を閉じてください。もう一度開くと、メモは残っていて、窓も前と同じ所に出ます。

画面を書き換えたら、2 つのコマンドをもう一度動かします。`native` は、そのたびに作り直されます。

## 5. インストーラーを作る

```sh
npx @okeru/webview installer native
```

Windows では [NSIS](https://nsis.sourceforge.io) 3 が要ります。`release` に、`.dmg`・`-setup.exe`・`.deb` のどれかができます。

[署名](signing.md)をするまでは、ほかの人が開くと警告が出るか、開けません。

次は、[ファイルを開いて保存する](files.md)、[メニューを付ける](menus.md)、[アプリの試験をする](testing.md)のどれかへ。
