# コマンドの実行とターミナル

ページから、パソコンに入っているプログラムを実行できます。アプリの中に、ユーザーのシェルが動く本物のターミナルを表示することもできます。この機能を使うと、パソコンのほとんどの操作がページからできるようになるため、使用することを指定したアプリでだけ動作します。配布する前に、[安全に使うために](#安全に使うために)を必ず読んでください。

```sh
bunx @okeru/webview dist --id io.example.app --allow any-command
```

## コマンドを実行する

```ts
import { runCommand } from '@okeru/webview/page';

const { code, output, errors } = await runCommand('git', ['status', '--short']);
console.log(code === 0 ? output : errors);
```

`runCommand()` は、プログラムが終了するまで待ちます。終了コードの意味はプログラムによって異なるため、`code` が 0 以外でもエラーにはなりません。引数はシェルを通さずにそのまま渡されるので、空白や引用符が含まれていても問題ありません。

| オプション | 説明                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------- |
| `cwd`      | 作業フォルダー。パス、または[ユーザーが選択した](files.md)フォルダーを指定する。省略すると、ユーザーのホームフォルダー |
| `env`      | 追加する環境変数                                                                                                       |
| `input`    | 標準入力に渡す文字列またはバイト列                                                                                     |
| `signal`   | 実行を中止するための `AbortSignal`。例: `AbortSignal.timeout(10_000)`                                                  |
| `encoding` | 出力の文字コード。省略すると UTF-8。日本語版 Windows の一部のプログラムでは `shift_jis` を指定する                     |

ユーザーが選択したファイルも、`runCommand('ffmpeg', ['-i', file, 'out.mp4'])` のように引数として渡せます。プログラムにはファイルのパスが渡りますが、ページにパスが伝わることはありません。Windows では、ファイルは渡せますが、フォルダーは渡せません。

パイプや `&&` を使う場合は、`runInShell('git log | head -5')` を使います。`sh`（Windows では `cmd.exe`）が 1 行のコマンドとして解釈します。**ファイル名など、自分で書いたもの以外の文字列は、絶対に埋め込まないでください。** たとえば `a & rm -rf ~` という文字列が入ると、別のコマンドとして実行されます。`runCommand()` では、この問題は起こりません。

## 動き続けるプログラムを使う

```ts
import { startCommand } from '@okeru/webview/page';

const server = await startCommand('bun', ['run', 'dev'], { cwd: '/Users/me/my-app' });
document.querySelector('#stop')?.addEventListener('click', () => void server.stop());

const show = (from: ReadableStream<Uint8Array<ArrayBuffer>>) =>
  from
    .pipeThrough(new TextDecoderStream())
    .pipeTo(new WritableStream({ write: (text) => document.body.append(text) }));
await Promise.all([show(server.output), show(server.errors)]);
console.log((await server.ended).code);
```

`output` と `errors` は、バイト列のストリームです。読み取らずにいると、約 1 MB たまったところでプログラムが待たされます。両方を読み取るか、使わないほうの `cancel()` を呼び出してください。`input` は書き込み用のストリームで、閉じると入力の終わりになります。`stop()` を呼び出すと、プログラムを終了します。

## ターミナルを表示する

okeru がシェルを起動し、画面の表示には [xterm.js](https://xtermjs.org) などのパッケージを使います。`bun add @xterm/xterm @xterm/addon-fit` で追加してください。

```ts
import { openTerminal } from '@okeru/webview/page';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';

import '@xterm/xterm/css/xterm.css';

const screen = new Terminal();
const fit = new FitAddon();
screen.loadAddon(fit);
screen.open(document.querySelector<HTMLElement>('#terminal')!);
fit.fit();

const shell = await openTerminal({ columns: screen.cols, rows: screen.rows });
const keys = shell.input.getWriter();
screen.onData((text) => void keys.write(text));
screen.onResize(({ cols, rows }) => void shell.resize(cols, rows));
addEventListener('resize', () => fit.fit());
// The shell waits until the screen has drawn what came before
await shell.output.pipeTo(
  new WritableStream({ write: (part) => new Promise((done) => screen.write(part, done)) }),
);
screen.write('\r\n[ended]');
```

シェルは本物の端末（macOS と Linux では pty、Windows では ConPTY）で動くため、色の表示、`vim`、`top`、Ctrl+C も使えます。Windows では、Windows 10 バージョン 1809 以降が必要です。起動するのは、ユーザーが設定しているシェルです。Windows では `cmd.exe` を起動します。`openTerminal({ program: 'powershell.exe' })` のように指定すると、別のプログラムを起動できます。`args`、`cwd`、`env` も指定できます。終了コードは `ended` で受け取れます。

## プログラムが終了するタイミング

プログラムは、起動したページと一緒に終了します。ウィンドウを閉じたとき、ページを再読み込みしたとき、別のページに移動したとき、`stop()` を呼び出したときに、まず終了を要求し、2 秒たっても終わらなければ強制終了します。プログラムが起動した別のプログラムも終了します。Windows では、コマンドはすぐに強制終了します。

- `nohup` などを使って端末から切り離したプログラムは、動き続けます
- コマンドが自分で終了した場合、そのコマンドが残したプログラムは動き続けます
- アプリが異常終了した場合、macOS と Linux では、何も出力しないコマンドが残ることがあります

## 実行できるコマンドを限定する

決まったコマンドだけを使うアプリでは、`any-command` の代わりに、使うコマンドを指定できます。指定したもの以外は実行できず、シェルやユーザーのターミナルも使えません。

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    commands: [
      ['git', 'status', '--short'],
      ['ffmpeg', '-i', '*', '-y', '*'],
    ],
  },
});
```

`*` は、ページが決める 1 つの引数を表します。`-` で始まる文字列は指定できないので、別のオプションとして解釈されることはありません。ページから `env` は指定できず、`cwd` にはユーザーが選択したフォルダーだけを指定できます。コマンドラインでは `--command "git status --short"` と書きます。

指定したプログラムで何ができるかも確認してください。`['sh', '-c', '*']` や `['bun', '*']` を指定すると、結局どんなコマンドでも実行できます。また、`git` はフォルダー内の設定に書かれたコマンドを実行することがあるため、他人が作ったフォルダーでは注意が必要です。

## 安全に使うために

`any-command` を指定したアプリのページに悪意のあるコードが入り込むと、ユーザーのすべてのファイルを読み取り、変更し、外部に送信できます。プログラムをインストールすることもできます。ファイルへのアクセスを制限していても、意味がなくなります。

okeru は、アプリに同梱したページからの要求だけを受け付けます。iframe、ほかのサイト、パソコン上のサーバーが表示するページからの要求は拒否します。ほかのサイトへのリンクは、ブラウザで開きます。使用することを指定していないアプリでは、何も実行できません。

アプリの開発者は、次のことを守ってください。

- **ページに Content-Security-Policy を設定する。** 外部から入り込んだコードが実行されるのを防げます。`index.html` に設定がない場合は、アプリの作成時に警告が表示されます

  ```html
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:"
  />
  ```

- **外部から受け取った内容を、HTML としてページに入れない。** プログラムの出力、ファイル名、サーバーのレスポンスは、`innerHTML` ではなく `textContent` で表示してください
- **ほかのサイトからスクリプトを読み込まない。** スクリプトはアプリに同梱し、追加するパッケージの内容も確認してください
- 変更や削除の前に、ユーザーに確認する
- 決まったコマンドだけで足りる場合は、そのコマンドだけを指定する

## 対応していないこと

- 管理者のパスワードを求めるダイアログの表示。ターミナルの中では `sudo` を使えます
- Windows で、`openTerminal()` の `program` に `.cmd` や `.bat` のファイルを指定すること。シェルを開き、その中で実行してください。`runCommand()` では実行できます
- Web Worker からの呼び出し。ページで呼び出し、結果を Web Worker に渡してください
- ブラウザでの実行。`NotSupportedError` で失敗するので、先に `isInWindow()` で確認してください
