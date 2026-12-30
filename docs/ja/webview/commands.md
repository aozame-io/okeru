# コマンドの実行とターミナル

ページから、パソコンに入っているプログラムを実行できます。アプリの中に、ユーザーのシェルを操作できるターミナルを表示することもできます。この機能を有効にすると、ページのコードが、パソコン上でユーザーにできることのほぼすべてをできるようになります。そのため、初期状態では無効です。使う場合は、アプリの作成時に `--allow any-command` を指定します。配布する前に、[安全に使うために](#安全に使うために)を必ず読んでください。

自分のアプリに固有の処理には、[独自のプログラム](helper.md)を同梱するほうが安全です。アプリに含まれ、ページからはほかのプログラムを実行できません。

```sh
bunx @okeru/webview dist --id io.example.app --allow any-command
```

## コマンドの実行

```ts
import { runCommand } from '@okeru/webview/page';

const { code, output, errors } = await runCommand('git', ['status', '--short']);
console.log(code === 0 ? output : errors);
```

`runCommand()` は、プログラムが終了するまで待ちます。終了コードの意味はプログラムによって異なるため、`code` が 0 以外でも例外は発生しません。成功したかどうかは `code` で判断してください。引数はシェルを通さずにそのまま渡されるので、空白や引用符が含まれていても問題ありません。ただし、Windows の `npm` のような `.cmd` や `.bat` のファイルは `cmd.exe` が読み取るため、okeru が引数をエスケープして渡します。

| オプション | 説明                                                                                                               |
| ---------- | ------------------------------------------------------------------------------------------------------------------ |
| `cwd`      | 作業フォルダー。パスか、[ユーザーが選択した](files.md)フォルダーを指定する。省略すると、ユーザーのホームフォルダー |
| `env`      | 追加する環境変数                                                                                                   |
| `input`    | 標準入力に渡す文字列またはバイト列                                                                                 |
| `signal`   | 実行を中止するための `AbortSignal`。例: `AbortSignal.timeout(10_000)`                                              |
| `encoding` | 出力の文字コード。省略すると UTF-8。日本語版 Windows の一部のプログラムでは `shift_jis` を指定する                 |

ユーザーが選択したファイルも、`runCommand('ffmpeg', ['-i', file, 'out.mp4'])` のように引数として渡せます。プログラムにはファイルのパスが渡ります。okeru がページにパスを伝えることはありませんが、プログラムの出力にパスが含まれることはあります。

パイプや `&&` を使う場合は、`runInShell('git log | head -5')` を使います。オプションと戻り値は `runCommand()` と同じです。`sh`（Windows では `cmd.exe`）が 1 行のコマンドとして解釈します。**ファイル名やユーザーの入力など、コードに直接書いた文字列以外は、絶対にコマンドに埋め込まないでください（コマンドインジェクション）。** たとえばファイル名が `a & rm -rf ~` だと、ホームフォルダーの中身がすべて削除されます。外部の文字列を渡す場合は、`runCommand()` の引数として渡してください。

## 動き続けるプログラム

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

`output` と `errors` は、バイト列のストリームです。読み取らないと、約 1 MB たまった時点でプログラムの書き込みがブロックされ、処理が止まります。両方を読み取るか、使わないストリームの `cancel()` を呼び出してください。`input` は書き込み用のストリームで、閉じると、プログラムに入力の終わり（EOF）が伝わります。`stop()` を呼び出すと、プログラムを終了します。

## ターミナルの表示

okeru が受け持つのは、シェルの起動と入出力です。画面の表示には、[xterm.js](https://xtermjs.org) などのパッケージが必要です。`bun add @xterm/xterm @xterm/addon-fit` で追加してください。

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
screen.focus();
// The shell waits until the screen has drawn what came before
await shell.output.pipeTo(
  new WritableStream({ write: (part) => new Promise((done) => screen.write(part, done)) }),
);
screen.write('\r\n[ended]');
```

シェルは擬似端末（macOS と Linux では pty、Windows では ConPTY）で動くため、色の表示や Ctrl+C のほか、`vim` や `top` のような全画面のプログラムも使えます。Windows では、Windows 10 バージョン 1809 以降が必要です。macOS と Linux ではユーザーのログインシェル、Windows では `cmd.exe` が起動します。`openTerminal({ program: 'powershell.exe' })` のように指定すると、別のプログラムを起動できます。`args`、`cwd`、`env` も指定できます。終了コードは `ended` で受け取れます。

アプリに[メニュー](menus.md)がある場合、メニューに設定したキーは、ページよりも先にメニューが受け取ります。たとえば `CmdOrCtrl+W` や `CmdOrCtrl+F` の項目があると、Windows と Linux では Ctrl+W や Ctrl+F がシェルに届きません。ターミナルにフォーカスがある間は、該当する項目の `key` を外したメニューを `setMenu()` で設定してください。macOS では Command が使われるため、Ctrl はそのままシェルに届きます。

## プログラムの終了

プログラムは、起動元のページと一緒に終了します。終了するのは、ウィンドウを閉じたとき、ページを再読み込みしたとき、別のページに移動したとき、`stop()` を呼び出したときです。macOS と Linux では、まずプログラムに終了を要求し、2 秒以内に終了しなければ強制終了します。`nohup` を付けたものも含めて、そのプログラムが起動した子プロセスも終了します。Windows では、コマンドはすぐに強制終了し、ターミナルはコンソールのウィンドウを閉じたときと同じように終了します。

- 常駐プログラム（デーモン）として親プロセスから独立したものや、`sudo` などで別のユーザーとして実行したものは、動き続けます
- コマンドが `stop()` などによらず自然に終了した場合、そのコマンドがバックグラウンドで起動した子プロセスは動き続けます
- アプリが異常終了した場合、macOS と Linux では、何も出力しないコマンドが動き続けることがあります

## 実行できるコマンドの限定

使うコマンドが決まっているアプリでは、`any-command` の代わりに、そのコマンドだけを許可してください。許可していないコマンドは実行できず、`runInShell()` と `openTerminal()` も使えません。

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    mayRun: [
      ['ffprobe', '-hide_banner', '<file>'],
      ['sw_vers', '-productVersion'],
    ],
  },
});
```

`<file>` の部分には、ユーザーが選択したファイルかフォルダーを 1 つ渡せます。ページがパスを直接書くことはできません。[`files`](disk.md) を指定したアプリでは、そこで指定したフォルダーの中のものも渡せます。ページには読み取りだけを許可したファイルも、コマンドは変更できます。`*` の部分には、ページが任意の引数を 1 つ渡せます。ただし、オプションとして解釈されるのを防ぐため、`-` で始まる文字列（Windows では `/` で始まる文字列も）は渡せません。ファイルを渡すには `<file>` を使います。コマンドはユーザーのホームフォルダーで実行され、ページから `cwd` と `env` は指定できません。`git` のように、作業フォルダーの設定に書かれた別のコマンドを実行するプログラムが多いためです。

コマンドラインでは `--may-run "ffprobe -hide_banner <file>"` のように、コマンドごとに指定します。空白で区切られるため、空白を含む引数は設定ファイルに書いてください。

許可するプログラムで何ができるかも確認してください。**`['sh', '-c', '*']` や `['bun', '*']` のように、渡されたコードを実行するプログラムを許可すると、`any-command` と同じくどんなコマンドでも実行できます。** また、`*` にはどんなパスや URL も渡せます。`['ffmpeg', '-i', '*', '*']` を許可すると、ユーザーのファイルを上書きしたり、外部に送信したりできてしまいます。

## 安全に使うために

`any-command` を指定したアプリのページに悪意のあるコードが入り込むと、そのコードは、ユーザーがアクセスできるすべてのファイルを読み取り、変更、削除し、外部に送信できます。別のプログラムをインストールすることもできます。[`files`](disk.md#アクセスできる範囲) などでファイルへのアクセスを制限していても、コマンドを通じて回避されます。

okeru は、アプリに同梱したページからの要求だけを受け付けます。iframe、ほかのサイト、パソコン上のサーバーが表示するページからの要求は拒否します。ほかのサイトへのリンクは、ブラウザで開きます。`any-command` も `mayRun` も指定していないアプリでは、コマンドを実行できません。

アプリの開発者は、次のことを守ってください。

- **使うコマンドが決まっている場合は、`any-command` を使わない。** [実行できるコマンドを限定](#実行できるコマンドの限定)してください
- **ページに Content-Security-Policy を設定する。** 外部から入り込んだコードが実行される危険を減らせます。ただし、これだけでは十分ではありません。`index.html` に設定がない場合は、アプリの作成時に警告が表示されます

  ```html
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; base-uri 'none'"
  />
  ```

- **外部から受け取った内容を、HTML としてページに入れない。** プログラムの出力、ファイル名、サーバーのレスポンスは、`innerHTML` ではなく `textContent` で表示してください
- **ほかのサイトからスクリプトを読み込まない。** スクリプトはアプリに同梱し、追加するパッケージの内容も確認してください
- **ファイルを変更、削除するコマンドは、実行前にユーザーに確認する**

## 対応していないこと

- 管理者のパスワードを求めるダイアログの表示。ターミナルの中では `sudo` を使えます
- Windows で、`openTerminal()` の `program` に `.cmd` や `.bat` のファイルを指定すること。`openTerminal()` でシェルを起動し、その中で実行してください。`runCommand()` では実行できます
- Web Worker からの呼び出し。ページで呼び出し、結果を Web Worker に渡してください
- 通常のブラウザで開いたページからの呼び出し。`NotSupportedError` が発生するので、先に `isInWindow()` で確認してください
