# プログラムと通信の関数

すべて `@okeru/webview/page` から import します。悪意のあるコードがページに入り込むと、これらの関数も使われるおそれがあります。アプリに必要な権限だけを指定してください。

## パソコンのプログラム

### `runCommand()`

```typescript
function runCommand(
  program: string,
  args?: readonly Argument[],
  options?: RunOptions,
): Promise<Result>;

type Argument = string | FileSystemHandle;

type RunOptions = CommandOptions & {
  input?: string | Uint8Array;
  signal?: AbortSignal;
  encoding?: string;
};

type CommandOptions = {
  cwd?: Argument;
  env?: Readonly<Record<string, string>>;
};

type Result = Ended & {
  readonly output: string;
  readonly errors: string;
};

type Ended = {
  readonly code: number | undefined;
};
```

[プログラムを実行](../commands.md#コマンドの実行)し、終了するまで待ちます。引数はシェルを通さず、そのままプログラムに渡されます。`--allow any-command` が必要です。[`mayRun`](../commands.md#実行できるコマンドの限定) に指定したコマンドも実行できますが、その場合は `cwd` と `env` を指定できません。

| 引数       | 説明                                                                   | 省略時                     |
| ---------- | ---------------------------------------------------------------------- | -------------------------- |
| `program`  | プログラムの名前かパス                                                 | 必須                       |
| `args`     | 引数。ユーザーが選択したファイルやフォルダーを渡すと、そのパスになる   | なし                       |
| `cwd`      | 作業フォルダー                                                         | ユーザーのホームフォルダー |
| `env`      | 追加する環境変数                                                       | なし                       |
| `input`    | 標準入力に渡す文字列またはバイト列                                     | なし                       |
| `signal`   | 実行を中止するための `AbortSignal`。`AbortSignal.timeout(10_000)` など | 中止しない                 |
| `encoding` | 出力の文字コード。`shift_jis` など                                     | `utf8`                     |

| 戻り値の項目       | 説明                                           |
| ------------------ | ---------------------------------------------- |
| `code`             | 終了コード。途中で止められた場合は `undefined` |
| `output`、`errors` | 標準出力と標準エラー出力の文字列               |

| エラー              | 発生する条件                                               |
| ------------------- | ---------------------------------------------------------- |
| `NotAllowedError`   | 実行する権限を指定していない                               |
| `NotFoundError`     | プログラムかフォルダーが見つからない                       |
| `signal` の理由     | `signal` で中止した。`AbortError` か `TimeoutError` になる |
| `NotSupportedError` | ブラウザで呼び出した                                       |

**`code` が 0 以外でも、エラーにはなりません。** 成功したかどうかは、`code` で判断してください。

```ts
import { runCommand } from '@okeru/webview/page';

const { code, output, errors } = await runCommand('git', ['status', '--short'], {
  cwd: '/Users/me/my-app',
  signal: AbortSignal.timeout(10_000),
});
console.log(code === 0 ? output : errors);
```

### `runInShell()`

```typescript
function runInShell(line: string, options?: RunOptions): Promise<Result>;
```

`git log | head -5` のような 1 行のコマンド `line` を、シェル（`sh`。Windows では `cmd.exe`）で実行します。`options`、戻り値、エラーは [`runCommand()`](#runcommand) と同じです。`--allow any-command` が必要です。`mayRun` の指定では使えません。

**`line` には、ファイル名など、自分のコードに書いていない文字列を含めないでください。** 別のコマンドとして実行されるおそれがあります。

```ts
import { runInShell } from '@okeru/webview/page';

const { output } = await runInShell('git log --oneline | head -5');
console.log(output);
```

### `startCommand()`

```typescript
function startCommand(
  program: string,
  args?: readonly Argument[],
  options?: CommandOptions,
): Promise<RunningCommand>;

type RunningCommand = Running & {
  readonly errors: ReadableStream<Uint8Array<ArrayBuffer>>;
};

type Running = {
  readonly input: WritableStream<string | Uint8Array>;
  readonly output: ReadableStream<Uint8Array<ArrayBuffer>>;
  readonly ended: Promise<Ended>;
  readonly stop: () => Promise<void>;
};
```

[動き続けるプログラム](../commands.md#動き続けるプログラム)を起動します。`program`、`args`、`cwd`、`env` と、失敗する条件は [`runCommand()`](#runcommand) と同じです。`--allow any-command` か `mayRun` の指定も、同じように必要です。ページを閉じると、プログラムも終了します。

| 戻り値の項目       | 説明                                                                                                                 |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `input`            | 文字列かバイト列を書き込むストリーム。閉じると、標準入力が終わる                                                     |
| `output`、`errors` | バイト列のストリーム。約 1 MB たまるとプログラムが止まるため、両方を読み取るか、使わないほうの `cancel()` を呼び出す |
| `ended`            | プログラムが終了すると完了する Promise。`code` は `runCommand()` と同じ                                              |
| `stop()`           | プログラムと、そこから起動されたプログラムを終了する                                                                 |

```ts
import { startCommand } from '@okeru/webview/page';

const server = await startCommand('bun', ['run', 'dev'], { cwd: '/Users/me/my-app' });
void server.errors.cancel();
const text = server.output.pipeThrough(new TextDecoderStream());
void text.pipeTo(new WritableStream({ write: (part) => console.log(part) }));
document.querySelector('#stop')?.addEventListener('click', () => void server.stop());
```

### `openTerminal()`

```typescript
function openTerminal(options?: TerminalOptions): Promise<Terminal>;

type TerminalOptions = CommandOptions & {
  columns?: number;
  rows?: number;
  program?: string;
  args?: readonly Argument[];
};

type Terminal = Running & {
  readonly resize: (columns: number, rows: number) => Promise<void>;
};
```

[ターミナル](../commands.md#ターミナルの表示)を開きます。出力は、xterm.js などのターミナルを表示するパッケージに渡します。`--allow any-command` が必要です。戻り値は [`startCommand()`](#startcommand) と同じですが、すべての出力が `output` に入るため、`errors` はありません。

| `options` の項目     | 説明                                 | 省略時                                   |
| -------------------- | ------------------------------------ | ---------------------------------------- |
| `columns`、`rows`    | 列数と行数                           | `80` と `24`                             |
| `program`            | 起動するプログラム                   | ユーザーのシェル。Windows では `cmd.exe` |
| `args`、`cwd`、`env` | [`runCommand()`](#runcommand) と同じ | `runCommand()` と同じ                    |

大きさが変わったら、新しい列数と行数を渡して `resize()` を呼び出してください。

```ts
import { openTerminal } from '@okeru/webview/page';

const shell = await openTerminal({ columns: 100, rows: 30 });
const keys = shell.input.getWriter();
await keys.write('ls\r');
await shell.resize(120, 40);
```

### `callHelper()`

```typescript
function callHelper(
  name: string,
  value?: unknown,
  files?: readonly FileSystemHandle[],
): Promise<unknown>;
```

アプリに同梱した[独自のプログラム](../helper.md)を呼び出し、その結果を返します。結果の形は検査されていないため、使う前に確認してください。`--helper` の指定が必要です。Rust で書いた場合は、代わりに[型の付いた関数](../rust.md)を使えます。

| 引数    | 説明                                                             | 省略時       |
| ------- | ---------------------------------------------------------------- | ------------ |
| `name`  | 処理の名前。自由に決められる                                     | 必須         |
| `value` | 渡す値。JSON で表せるもの                                        | 何も渡さない |
| `files` | ユーザーが選択したファイルやフォルダー。プログラムにはパスが渡る | なし         |

プログラムがエラーを返すと、そのメッセージの `Error` で失敗します。プログラムを同梱していないアプリでは `NotAllowedError`、ブラウザでは `NotSupportedError` で失敗します。

```ts
import { callHelper } from '@okeru/webview/page';

const [file] = await showOpenFilePicker();
const lines = await callHelper('count', { empty: false }, [file]);
if (typeof lines === 'number') console.log(`${lines} lines`);
```

## サーバーとの通信

### `appFetch()`

```typescript
function appFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
```

[CORS の許可がなくても使える `fetch()`](../fetch.md) です。[`connect`](../connect.md) に指定した接続先と通信できます。`input`、`init`、戻り値の `Response` は、`fetch()` と同じです。ブラウザでは、通常の `fetch()` として動作します。時間の制限はないため、必要なら `signal` を渡してください。

| エラー            | 発生する条件                                                               |
| ----------------- | -------------------------------------------------------------------------- |
| `NotAllowedError` | 接続先が `connect` に含まれていない。メッセージに接続先が表示される        |
| `TypeError`       | `fetch()` と同じく、応答がない。または、ストリームをもう一度送る必要がある |
| `signal` の理由   | `signal` で中止した                                                        |

404 などの応答は、エラーになりません。`ok` で判断してください。

```ts
import { appFetch } from '@okeru/webview/page';

const answer = await appFetch('https://api.example.com/items', {
  signal: AbortSignal.timeout(10_000),
});
if (!answer.ok) throw new Error(`The server said ${answer.status}`);
const items: unknown = await answer.json();
```

## ほかのアプリへの貼り付け

### `pasteIntoOtherApp()`

```typescript
function pasteIntoOtherApp(text?: string): Promise<boolean>;
```

直前に使っていたアプリに切り替えて、`text` を[貼り付けます](../paste.md)。`text` を省略すると、クリップボードの内容を貼り付けます。渡したテキストは、クリップボードに残ります。貼り付けのキー操作を送ったかどうかを返します。途中でユーザーが別のアプリに切り替えた場合や、前の貼り付けが終わっていない場合は `false` です。ブラウザでは、テキストをコピーするだけで、`false` を返します。`--allow paste` が必要です。

```ts
import { pasteIntoOtherApp } from '@okeru/webview/page';

const isPasted = await pasteIntoOtherApp('Thank you for your message.');
if (!isPasted) alert('It is copied. Paste it yourself.');
```

### `mayPaste()`

```typescript
function mayPaste(): Promise<boolean>;
```

ほかのアプリへの貼り付けが、OS で許可されているかどうかを返します。macOS では、先に [`askToPaste()`](#asktopaste) でユーザーに許可を求める必要があります。Wayland とブラウザでは `false` を返します。`--allow paste` が必要です。

```ts
import { mayPaste } from '@okeru/webview/page';

document.querySelector<HTMLElement>('#allow-pasting')!.hidden = await mayPaste();
```

### `askToPaste()`

```typescript
function askToPaste(guide?: Guide | false): Promise<boolean>;

type Guide = {
  color?: string;
  text?: string;
};
```

まだ許可されていなければ、[許可する方法](../paste.md#macos-で許可を求める)をユーザーに表示します。ユーザーの操作を待たずに、その時点の [`mayPaste()`](#maypaste) と同じ値を返します。`--allow paste` が必要です。

`guide` では、macOS の[設定画面の横に出る案内](../paste.md#設定画面の横に出る案内)を変更できます。`false` を渡すと、案内を表示しません。

| `guide` の項目 | 説明                                       | 省略時             |
| -------------- | ------------------------------------------ | ------------------ |
| `color`        | 枠の色。`#rrggbb` の形式                   | 赤（`#d92d20`）    |
| `text`         | アプリが許可を必要とする理由。300 文字まで | 手順だけを表示する |

```ts
import { askToPaste } from '@okeru/webview/page';

document.querySelector('#allow-pasting')?.addEventListener('click', () => {
  void askToPaste({ text: 'Memo pastes the phrase that you choose.' });
});
```

## ログイン

### `signInAt()`

```typescript
function signInAt(address: string, back: string): Promise<string | undefined>;
```

サービスのログインページを、ユーザーのブラウザで開きます。ログインが終わると、アプリに戻るリンクを返し、ウィンドウを手前に表示します。このリンクはどの Web サイトからでも開けるため、[含まれる値を必ず確認](../signing-in.md)してください。

| 引数      | 説明                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `address` | サービスのログインページの URL。`https` で始まる                                                                                |
| `back`    | 戻るリンクの先頭部分。例: `notes://signed-in`。`notes` の部分を、マニフェストの [`protocol_handlers`](../links.md) に書いておく |

もう一度呼び出すと、前の呼び出しは `undefined` を返します。ユーザーがブラウザでページを閉じても、アプリには通知されません。`address` か `back` が使えない値のときは `TypeError`、ブラウザで呼び出したときは `Error` になります。

```ts
import { signInAt } from '@okeru/webview/page';

document.querySelector('#sign-in')?.addEventListener('click', async () => {
  const link = await signInAt('https://login.example.com/authorize?…', 'notes://signed-in');
  if (link !== undefined) console.log(new URL(link).searchParams.get('code'));
});
```

## パスワードと本人確認

### `getSecret()`

```typescript
function getSecret(name: string): Promise<string | undefined>;
```

`name` という名前で[保存した値](../secrets.md)を返します。ない場合と、ブラウザでは `undefined` を返します。`--allow secrets` が必要です。`verify` を指定して保存した値の場合は、OS が先に本人確認を行います。拒否されるか確認できないと、`NotAllowedError` で失敗します。

```ts
import { getSecret } from '@okeru/webview/page';

const token = await getSecret('token');
if (token === undefined) location.assign('/sign-in.html');
```

### `setSecret()`

```typescript
function setSecret(
  name: string,
  text: string | null,
  options?: {
    verify?: string;
  },
): Promise<void>;
```

パスワードやトークンを、[OS の保管場所](../secrets.md)に保存します。`null` を渡すと削除します。ブラウザでは何も保存しません。`--allow secrets` が必要です。

| 引数     | 説明                                                                                                                                                       | 省略時             |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `name`   | 名前。1 から 255 文字まで                                                                                                                                  | 必須               |
| `text`   | 保存する値。2560 バイトまで。`verify` を指定した場合は 2048 バイトまで                                                                                     | 必須               |
| `verify` | 取り出すときに[本人確認](../secrets.md#本人確認が通ったときだけ取り出す)を行い、その画面にこの文を表示する。1 から 100 文字まで。`--allow identity` も必要 | 本人確認を行わない |

| エラー              | 発生する条件                                                                              |
| ------------------- | ----------------------------------------------------------------------------------------- |
| `NotAllowedError`   | ユーザーが保管場所のロックを解除しなかったか、拒否した                                    |
| `NotSupportedError` | キーリングのない Linux で呼び出した。または、本人確認を使えない環境で `verify` を指定した |
| `InvalidStateError` | 長さが上限を超えている                                                                    |

```ts
import { setSecret } from '@okeru/webview/page';

export const signIn = (token: string) => setSecret('token', token);
export const signOut = () => setSecret('token', null);
```

### `canVerifyPerson()`

```typescript
function canVerifyPerson(): Promise<boolean>;
```

[本人確認](../verify.md)を使えるかどうかを返します。Linux、ブラウザ、本人確認が設定されていない環境では `false` です。`--allow identity` が必要です。

```ts
import { canVerifyPerson } from '@okeru/webview/page';

document.querySelector<HTMLElement>('#show-diary')!.hidden = !(await canVerifyPerson());
```

### `verifyPerson()`

```typescript
function verifyPerson(reason: string): Promise<Verdict>;

type Verdict = 'verified' | 'refused' | 'unavailable';
```

指紋、顔、PIN、パスワードなどによる本人確認を行います。`reason` は、確認の画面に表示されます。日本語では「日記を表示」のような形にします。`--allow identity` が必要です。

| 戻り値          | 意味                                                                                           |
| --------------- | ---------------------------------------------------------------------------------------------- |
| `'verified'`    | 本人だと確認できた                                                                             |
| `'refused'`     | ユーザーが確認の画面を閉じたか、確認できなかった                                               |
| `'unavailable'` | 本人確認を使えない。Linux とブラウザでは常にこの値になる。**確認できたものとして扱わないこと** |

```ts
import { verifyPerson } from '@okeru/webview/page';

document.querySelector('#show-diary')?.addEventListener('click', async () => {
  const verdict = await verifyPerson('show the diary');
  if (verdict === 'verified') document.querySelector<HTMLElement>('#diary')!.hidden = false;
});
```
