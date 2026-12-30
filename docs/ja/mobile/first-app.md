# 最初のアプリ

小さなメモアプリを作り、シミュレーターやエミュレーターで開きます。[Bun](https://bun.sh) のほかに、iPhone と iPad では Mac と Xcode、Android では Android Studio が必要です。詳しくは[必要な環境](introduction.md#必要な環境)を参照してください。

## 1. Web アプリを作る

```sh
bun create vite notes --template vanilla-ts
cd notes
bun install
bun add -d @okeru/mobile@alpha
cp public/favicon.svg public/icon.svg
```

このガイドは `@alpha` のバージョンについて説明しているため、タグは外さないでください。最後の行では、プロジェクトに付属する画像をアイコンとして使っています。あとで自分の `icon.svg` に置き換えてください。

アプリの名前を、`index.html` の `<title>` に書きます。

```html
<title>Notes</title>
```

## 2. ページを書く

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

これは普通の Web ページです。`bun run dev` を実行し、ブラウザのウィンドウの幅を狭くして確認できます。

## 3. アプリの ID を決める

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/mobile/config';

export default defineConfig({
  mobile: { id: 'io.example.notes' },
});
```

ID は、ほかのアプリと区別するための名前です。自分のドメインを逆順にしたものを使ってください。ストアに公開したあとは変更できません。

## 4. アプリを開く

```sh
bun run build
bunx @okeru/mobile
bunx @okeru/mobile run iphone
```

最初のコマンドでページをビルドし、2 番目で `mobile` にプロジェクトを出力し、3 番目でアプリをビルドしてシミュレーターで開きます。Android の場合は、先に Android Studio でエミュレーターを起動してから、次のコマンドを実行します。

```sh
bunx @okeru/mobile run android
```

メモを追加してアプリを閉じ、もう一度開いてください。メモが残っています。

`mobile` は実行するたびに作り直されるので、`.gitignore` に追加して git の管理から外してください。

## 5. 変更を反映する

ページを変更したら、3 つのコマンドをもう一度実行します。1 つのスクリプトにまとめる方法と、ほとんどの作業をブラウザで進める方法は、[開発とデバッグ](developing.md)で説明しています。

次は、[アプリで使える機能](in-the-app.md)、[サーバーとの通信](server.md)、[ストアへの公開](stores.md)に進んでください。
