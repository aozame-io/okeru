# ページで使う関数

すべて `@okeru/pwa` から import します。サーバーでのレンダリング中は何もしません。

| 関数                                                      | 説明                                                                                                                                                                                                   |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`startPwa(options)`](#startpwa)                          | サービスワーカーを起動する。[インストール](../install-button.md)や[更新](../updates.md)ができるかどうかがわかる。`get`、`subscribe`、`install`、`update`、`forget` がある                              |
| [`outbox()`](#outbox)                                     | [送信待ちのデータ](../sending.md#送信待ちのデータを表示する)を扱う。`get`、`subscribe`、`read`、`send`、`drop` がある                                                                                  |
| [`onChanged(listener)`](#onchanged)                       | キャッシュしたレスポンスの[内容が変わった](../api-answers.md)ときに通知する                                                                                                                            |
| [`onReceived(listener)`](#onreceived)                     | [ほかのアプリから共有されたデータ](../sharing.md)や、アプリで開いたファイルを受け取る                                                                                                                  |
| [`notify({ title, body, open })`](#notify)                | アプリを開いている間に、[通知](../notifications.md#ページから表示する)を表示する                                                                                                                       |
| [`closeNotice(tag)`](#closenotice)                        | この `tag` の通知を消す                                                                                                                                                                                |
| [`canPush()`](#canpush)                                   | このブラウザで[通知](../notifications.md)を受け取れるかどうかを返す                                                                                                                                    |
| [`startPush({ server, headers })`](#startpush)            | 通知の許可を求め、端末をサーバーに登録する。[状態](../notifications.md#2-ページにボタンを置く)を返す。代わりに公開鍵を渡すと、サーバーに必要な情報を返す                                               |
| [`renewPush({ headers })`](#renewpush)                    | 許可を求めずに状態を返し、端末の現在の送信先をサーバーに伝える                                                                                                                                         |
| [`stopPush()`](#stoppush)                                 | 通知の受け取りをやめ、サーバーに伝える                                                                                                                                                                 |
| [`keepAwake({ onChange })`](#keepawake)                   | [画面のスリープを防ぐ](../keep-awake.md)                                                                                                                                                               |
| [`every(pause, task, { first, retry, timeout })`](#every) | 時刻に合わせて処理を[繰り返す](../always-open.md)。`now`、`stop` がある。時間の単位はすべてミリ秒                                                                                                      |
| [`createTask((signal, ...given) => result)`](#createtask) | 時間のかかる処理の状態 `{ isRunning, value, error }` を管理し、[どのフレームワークでも表示できる](../../webview/rust.md#reactvuesvelte-で表示する)ようにする。`get`、`subscribe`、`run`、`stop` がある |
| [`toggleFullscreen()`](#togglefullscreen)                 | ページの[全画面表示](../always-open.md#全画面で表示する)を切り替える                                                                                                                                   |
| [`openedAsApp()`](#openedasapp)                           | ページが[アイコンから開かれた](../always-open.md#アプリとして開かれているかを判定する)かどうかを返す                                                                                                   |
| [`storageState()`](#storagestate)                         | [ストレージの使用状況](../always-open.md#端末のストレージ)を返す。`usage`、`quota`、`persisted` がある                                                                                                 |
| [`askPersist()`](#askpersist)                             | ストレージのデータを自動で削除しないよう、ブラウザに要求する                                                                                                                                           |

それぞれの型、省略時の値、使用例は、このあとの各項目にあります。

## 起動

### `startPwa()`

```typescript
function startPwa(options?: PwaOptions): Pwa;

type PwaOptions = {
  worker?: string;
  every?: number;
  reload?: () => boolean | Promise<boolean>;
  within?: number;
  texts?: PwaTexts;
};

type PwaTexts = {
  addToHomeScreen?: Localized;
  addToHomeScreenSteps?: Localized;
  addToDock?: Localized;
  addToDockSteps?: Localized;
  openInBrowser?: Localized;
  openInBrowserSteps?: Localized;
  close?: Localized;
};

type Localized = string | Readonly<Record<string, string>>;

type Pwa = {
  get: () => PwaState;
  subscribe: (listener: (state: PwaState) => void) => () => void;
  update: () => void;
  install: () => Promise<boolean>;
  forget: () => Promise<void>;
};

type PwaState = {
  canInstall: boolean;
  way: 'prompt' | 'ios' | 'mac' | 'browser' | undefined;
  installed: boolean;
  ready: boolean;
  version: string | undefined;
  until: Date | undefined;
  online: boolean;
  copied: Date | undefined;
};
```

サービスワーカーを起動します。[`@okeru/webview` のウィンドウ](../../webview/updates.md)では、アプリの自動更新を始めます。ページの最初に 1 回呼び出してください。何度呼び出しても同じオブジェクトを返し、オプションは最初の呼び出しのものだけが使われます。2 回目以降に別のオプションを渡すと、コンソールに警告が出ます。`texts` だけは、あとから渡したものも追加されます。

| `options` の項目 | 説明                                                                                                                                                                                      | 省略時                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `every`          | ページを開いている間に、[新しいバージョンを確認する](../updates.md#更新を確認するタイミング)間隔（分）。`0` にすると、ページを開いたときと、ページに戻ったときだけ確認する                | `60`                                                |
| `within`         | 新しいバージョンを見つけてから、[自動で再読み込みする](../updates.md#更新の期限を設定する)までの時間（分）。最短は `1`                                                                    | 期限なし                                            |
| `reload`         | 新しいバージョンが届いたあと、5 秒ごとに呼び出される関数。`true` を返すと[ページを再読み込みし](../updates.md#操作する人がいない画面)、保存していない入力内容は失われる。Promise も返せる | `within` の期限がなければ、自動では再読み込みしない |
| `worker`         | サービスワーカーの URL。ビルドのオプション `worker` でファイル名を変更した場合に、`/worker.js` のように指定する                                                                           | manifest と同じ場所の `sw.js`                       |
| `texts`          | [`install()` が表示する文章](../languages.md#インストール手順)。それぞれ、全言語共通の文字列か、言語ごとの文章を指定する（`Localized`）                                                   | 日本語か英語の文章                                  |

> [!WARNING]
> 公開したあとで、サービスワーカーのファイル名を変更しないでください。以前アクセスしたユーザーの端末には、古いファイル名のサービスワーカーが残り続けます。

| `texts` の項目                            | 表示される場所                                  |
| ----------------------------------------- | ----------------------------------------------- |
| `addToHomeScreen`、`addToHomeScreenSteps` | iPhone と iPad                                  |
| `addToDock`、`addToDockSteps`             | Mac の Safari                                   |
| `openInBrowser`、`openInBrowserSteps`     | LINE など、インストールできないアプリ内ブラウザ |
| `close`                                   | 手順の下のボタン                                |

サービスワーカーを起動できなくても、`startPwa()` はエラーを投げません。コンソールに警告を出し、アプリは通信が必要な普通のページとして動き続けます。

戻り値のオブジェクトには、次のメソッドがあります。

| 戻り値のメソッド      | 説明                                                                                                                                                                             |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get()`               | 現在の状態を返す                                                                                                                                                                 |
| `subscribe(listener)` | 呼び出した時点と、状態が変わるたびにリスナーを呼び出す。購読を解除する関数を返す                                                                                                 |
| `install()`           | [インストール](../install-button.md)の確認か手順を表示する。ユーザーが確認に同意すると `true` を返す。手順を表示した場合は、常に `false` を返す                                  |
| `update()`            | ページを再読み込みして[新しいバージョン](../updates.md)に切り替える。`@okeru/webview` のウィンドウでは、新しいバージョンのアプリを開き直す。新しいバージョンがなければ何もしない |
| `forget()`            | [ユーザーの個人データ](../signing-in.md)のキャッシュと、送信待ちのデータを削除する。ログアウトのときに呼び出す                                                                   |

`install()` は、ボタンが押されたときに呼び出してください。[ブラウザの確認](https://developer.mozilla.org/en-US/docs/Web/API/BeforeInstallPromptEvent/prompt)は、ユーザーが操作したときにしか表示できません。

状態には、次の項目があります。

| 状態の項目   | 説明                                                                                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `canInstall` | [インストールボタン](../install-button.md)を表示するかどうか                                                                                                              |
| `way`        | インストールの方法。`'prompt'`（ブラウザが確認する）、`'ios'`、`'mac'`、`'browser'`（先に普通のブラウザで開く必要がある）のいずれか。インストールできなければ `undefined` |
| `installed`  | アプリが専用のウィンドウで動いているか、たった今インストールされたかどうか                                                                                                |
| `ready`      | [新しいバージョン](../updates.md)が届いているかどうか                                                                                                                     |
| `version`    | 新しいバージョンの番号。取得できるのは[専用のウィンドウで動くアプリ](../../webview/updates.md)だけで、ブラウザでは `undefined` になる                                     |
| `until`      | 自動で再読み込みする予定時刻。`within` を指定し、新しいバージョンが届いている場合だけ入る                                                                                 |
| `online`     | ブラウザの `navigator.onLine` の値。実際には通信できない状態でも `true` になることがある                                                                                  |
| `copied`     | [以前アクセスしたときのコピー](../server-pages.md)を表示している場合に、そのページが作られた日時。それ以外は `undefined`                                                  |

```ts
import { startPwa } from '@okeru/pwa';

const pwa = startPwa({ every: 30 });
const install = document.querySelector<HTMLButtonElement>('#install')!;
const update = document.querySelector<HTMLButtonElement>('#update')!;

pwa.subscribe(({ canInstall, ready }) => {
  install.hidden = !canInstall;
  update.hidden = !ready;
});
install.addEventListener('click', () => pwa.install());
update.addEventListener('click', () => pwa.update());
```

## 通知

### `notify()`

```typescript
function notify(message: NotifyOptions): Promise<PushState>;

type NotifyOptions = NoticeMessage & {
  at?: Date;
};

type NoticeMessage = {
  title: string;
  body?: string;
  open?: string;
  icon?: string;
  image?: string;
  badge?: number;
  tag?: string;
  silent?: boolean;
  buttons?: readonly {
    title: string;
    open: string;
  }[];
};

type PushState = 'on' | 'off' | 'refused' | 'install' | 'unsupported';
```

アプリを開いている間に、通知を表示します。バックグラウンドでも表示できます。まだ許可を求めていない場合は、先にブラウザが許可を求めます。これはボタンが押された直後にしかできないため、最初の `notify()` はボタンが押されたときに呼び出してください。

| `message` の項目 | 説明                                                                                                     | 省略時               |
| ---------------- | -------------------------------------------------------------------------------------------------------- | -------------------- |
| `title`          | タイトル                                                                                                 | 必須                 |
| `body`           | 本文                                                                                                     | なし                 |
| `open`           | 通知を押したときに開くページ。`/inbox` など                                                              | アプリのトップページ |
| `icon`           | 本文の横に表示する小さい画像                                                                             | ブラウザの既定の表示 |
| `image`          | 大きい画像。Chrome や Edge などだけが表示する                                                            | なし                 |
| `badge`          | アプリのアイコンに付ける数字。`0` で消える                                                               | 変更しない           |
| `tag`            | 同じ `tag` の通知を置き換える                                                                            | 置き換えない         |
| `silent`         | `true` にすると音を鳴らさない                                                                            | OS の設定に従う      |
| `buttons`        | ボタン。`title` と `open` の組を 2 つまで。表示しないブラウザもある                                      | なし                 |
| `at`             | 表示する日時。[`@okeru/webview` のウィンドウ](../../webview/notifications.md#日時を指定する)でだけ使える | すぐに表示           |

表示すると `'on'` を返します。表示しなかった場合は、その理由を返します。`'off'`（許可を求めていない）、`'refused'`（拒否された）、`'install'`（iPhone や iPad で、ホーム画面に追加されていない）、`'unsupported'`（対応していない）のいずれかです。ブラウザで `at` に未来の日時を指定した場合も、`'unsupported'` になります。

```ts
import { notify } from '@okeru/pwa';

document.querySelector('#remind')?.addEventListener('click', async () => {
  const state = await notify({ title: 'Tea is ready', open: '/timer', tag: 'tea' });
  if (state !== 'on') console.log(`Not shown: ${state}`);
});
```

### `closeNotice()`

```typescript
function closeNotice(tag: string): Promise<void>;
```

指定した `tag` の通知をすべて消します。サーバーから送信した通知も対象です。該当する通知がなければ、何もしません。

```ts
import { closeNotice } from '@okeru/pwa';

await closeNotice('tea');
```

### `canPush()`

```typescript
function canPush(): boolean;
```

このブラウザが、サーバーからの通知を受け取れるかどうかを返します。iPhone や iPad では、ホーム画面に追加するまで `false` です。`@okeru/webview` のウィンドウでも、[別の方法](../../webview/notifications.md)で受け取るため `false` になります。ボタンの表示を切り替えるには、これらの場合をすべて判別できる [`renewPush()`](#renewpush) を使ってください。

```ts
import { canPush } from '@okeru/pwa';

console.log(canPush() ? 'Push works here' : 'No push here');
```

### `startPush()`

```typescript
function startPush(options?: PushServer): Promise<PushState>;
function startPush(key: string): Promise<PushSubscriptionJSON | undefined>;

type PushServer = {
  server?: string;
  headers?: Readonly<Record<string, string>>;
};
```

通知の許可を求め、端末をサーバーに登録します。ボタンが押されたときに呼び出してください。

| `options` の項目 | 説明                                                                             | 省略時        |
| ---------------- | -------------------------------------------------------------------------------- | ------------- |
| `server`         | サーバーで [`answer()`](../notifications.md#3-サーバーを用意する) を呼び出す URL | `/okeru-push` |
| `headers`        | リクエストに付けるヘッダー。`authorization` など                                 | なし          |

[`notify()`](#notify) と同じ、状態を示す文字列を返します。サーバーが正しく応答しなかった場合は、応答の内容を示す `Error` で失敗します。

代わりに公開鍵（VAPID）を `key` に渡すと、サーバーには何も送らず、登録情報を返します。[外部のサービス](../notifications.md#web-push-や外部のサービスから送信する)から送信する場合に使います。拒否された場合や、対応していない場合は `undefined` を返します。

```ts
import { startPush } from '@okeru/pwa';

document.querySelector('#news')?.addEventListener('click', async () => {
  const state = await startPush({ server: '/api/push' });
  if (state === 'refused') console.log('Allow it in the settings of the browser');
});
```

### `renewPush()`

```typescript
function renewPush(options?: RenewOptions): Promise<PushState>;

type RenewOptions = Pick<PushServer, 'headers'>;
```

ユーザーに許可を求めずに、現在の状態を返します。同時に、端末の現在の宛先 URL をサーバーに伝えます。宛先 URL はブラウザによって変更されることがあるため、アプリを開くたびに呼び出してください。`headers` は [`startPush()`](#startpush) と同じです。送信先のサーバーは、`startPush()` で指定したものです。サーバーに接続できない場合は、コンソールに出力するだけで失敗にはならず、前回の登録がそのまま使われます。

```ts
import { renewPush } from '@okeru/pwa';

const state = await renewPush();
document.querySelector<HTMLElement>('#news')!.hidden = state !== 'off';
```

### `stopPush()`

```typescript
function stopPush(): Promise<PushSubscriptionJSON | undefined>;
```

この端末での通知の受け取りをやめ、サーバーに伝えます。解除した登録情報を返すので、自分でサーバーに登録していた場合はその削除に使えます。登録がなければ `undefined` を返します。

```ts
import { stopPush } from '@okeru/pwa';

export async function signOut(): Promise<void> {
  await stopPush();
  await fetch('/api/sign-out', { method: 'POST' });
}
```

## データ

### `outbox()`

```typescript
function outbox(): Outbox;

type Outbox = {
  get: () => readonly WaitingRequest[];
  subscribe: (listener: (waiting: readonly WaitingRequest[]) => void) => () => void;
  read: (id: string) => Promise<Response | undefined>;
  send: (id?: string) => Promise<void>;
  drop: (id: string) => Promise<void>;
};

type WaitingRequest = {
  id: string;
  url: string;
  method: string;
  since: number;
  stopped?: number | 'old';
};
```

[`resend`](../sending.md) に指定した送信先へオフライン中に送信され、まだ届いていないリクエストを扱います。

| メソッド              | 説明                                                                          |
| --------------------- | ----------------------------------------------------------------------------- |
| `get()`               | 送信待ちのリクエストを、古い順にすべて返す                                    |
| `subscribe(listener)` | 呼び出した時点と、変わるたびにリスナーを呼び出す。購読を解除する関数を返す    |
| `read(id)`            | 送信した内容を `Response` で返す。すでに送信待ちでなければ `undefined` を返す |
| `send(id)`            | すぐに再送する。`id` を省略すると、すべてを再送する                           |
| `drop(id)`            | 送信をあきらめて削除する                                                      |

リクエストには、次の項目があります。

| 項目            | 説明                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `id`            | `read()`、`send()`、`drop()` に渡す ID                                                                                   |
| `url`、`method` | 送信先とメソッド                                                                                                         |
| `since`         | 送信した日時。`Date.now()` と同じミリ秒                                                                                  |
| `stopped`       | 再送をやめた理由。`400` などのサーバーのステータスか、1 週間が過ぎたことを示す `'old'`。再送を続けている間は `undefined` |

```ts
import { outbox } from '@okeru/pwa';

const waiting = outbox();
const stop = waiting.subscribe((all) => {
  document.querySelector('#waiting')!.textContent = `${all.length} to send`;
});
document.querySelector('#send')?.addEventListener('click', () => void waiting.send());
```

### `onChanged()`

```typescript
function onChanged(listener: (url: string) => void): () => void;
```

キャッシュしたレスポンスを表示したあとで、サーバーから違う内容が届いたときに、その `url` を `listener` に渡します。[`stale-while-revalidate`](../api-answers.md) を指定したパスが対象です。終了するための関数を返します。

```ts
import { onChanged } from '@okeru/pwa';

const stop = onChanged((url) => {
  if (new URL(url, location.href).pathname === '/api/items') location.reload();
});
```

### `onReceived()`

```typescript
function onReceived(listener: Listener): () => void;

type Listener = (received: Received) => unknown;

type Received = {
  how: 'shared' | 'opened';
  title: string;
  text: string;
  url: string;
  files: File[];
  handles: FileSystemFileHandle[];
};
```

[ほかのアプリから共有されたデータ](../sharing.md)と、アプリで開いたファイルを `listener` に渡します。呼び出す前に届いていたものも渡します。受け取るのは 1 つだけで、あとから登録した関数が引き継ぎます。終了するための関数を返します。

| 受け取る項目           | 説明                                                                             |
| ---------------------- | -------------------------------------------------------------------------------- |
| `how`                  | 共有されたときは `'shared'`、ファイルを開いたときは `'opened'`                   |
| `title`、`text`、`url` | 共有された内容。なければ空の文字列                                               |
| `files`                | ファイル                                                                         |
| `handles`              | 開いたファイルのハンドル。`files` と同じ順番で、元のファイルに保存するときに使う |

`listener` が例外を投げると、共有されたデータは最長で 1 日残り、次にアプリを開いたときにもう一度渡されます。

```ts
import { onReceived } from '@okeru/pwa';

onReceived(async ({ how, text, files }) => {
  if (how === 'shared') document.querySelector('textarea')!.value = text;
  console.log(await files[0]?.text());
});
```

### `storageState()`

```typescript
function storageState(): Promise<StorageState>;

type StorageState = {
  usage: number | undefined;
  quota: number | undefined;
  persisted: boolean | undefined;
};
```

端末に保存しているデータの量を返します。ブラウザが情報を提供しない項目は `undefined` になります。

| 戻り値の項目 | 説明                                                     |
| ------------ | -------------------------------------------------------- |
| `usage`      | 使用量（バイト）。ブラウザが意図的に精度を落とした概算値 |
| `quota`      | 保存できる上限（バイト）                                 |
| `persisted`  | ブラウザが自動で削除しないと約束しているかどうか         |

```ts
import { storageState } from '@okeru/pwa';

const { usage = 0, quota } = await storageState();
if (quota !== undefined && usage > quota * 0.9) console.log('Nearly full');
```

### `askPersist()`

```typescript
function askPersist(): Promise<boolean | undefined>;
```

端末の空き容量が不足しても、サイトのデータを削除しないようブラウザに要求します。認められたかどうかを返します。ブラウザが対応していなければ `undefined` を返します。インストールしたアプリでは `startPwa()` が自動で要求しますが、Firefox ではユーザーへの確認が表示されるため要求しません。

```ts
import { askPersist } from '@okeru/pwa';

const isKept = await askPersist();
if (isKept !== true) console.log('Save a copy somewhere else, too');
```

## アプリを開いている間

### `keepAwake()`

```typescript
function keepAwake(options?: AwakeOptions): () => void;

type AwakeOptions = {
  onChange?: (state: AwakeState) => void;
};

type AwakeState = 'on' | 'off' | 'refused' | 'unsupported';
```

戻り値の関数を呼び出すまで、[画面のスリープを防ぎます](../keep-awake.md)。ページが非表示になったあとで再び表示されると、もう一度ブラウザに要求します。

`options` の `onChange` は、状態が変わるたびに、その状態を引数として呼び出されます。省略すると、通知されません。

| 状態            | 意味                                                           |
| --------------- | -------------------------------------------------------------- |
| `'on'`          | 画面は消えない                                                 |
| `'off'`         | 今は防いでいない。ページが非表示か、ブラウザが解除した         |
| `'refused'`     | バッテリーの残量が少ないなどの理由で、ブラウザが許可しなかった |
| `'unsupported'` | このブラウザは対応していない                                   |

例外を投げることはありません。

```ts
import { keepAwake } from '@okeru/pwa';

const letSleep = keepAwake({
  onChange: (state) => document.body.classList.toggle('stays-on', state === 'on'),
});
document.querySelector('#done')?.addEventListener('click', letSleep);
```

### `every()`

```typescript
function every(pause: number, task: (signal: AbortSignal) => unknown, options?: EveryOptions): Job;

type EveryOptions = {
  first?: number;
  retry?: number | ((failed: number) => number);
  timeout?: number;
};

type Job = {
  now: () => Promise<boolean>;
  stop: () => void;
};
```

時刻に合わせて、処理を[繰り返します](../always-open.md)。端末がスリープしていた場合は、予定の時刻を過ぎていれば、復帰後すぐに実行します。**時間の単位は、すべてミリ秒です。**

| 引数      | 説明                                                                                   | 省略時                                    |
| --------- | -------------------------------------------------------------------------------------- | ----------------------------------------- |
| `pause`   | 実行する間隔                                                                           | 必須                                      |
| `task`    | 実行する関数。`fetch()` に渡す `signal` を受け取る。例外を投げると失敗とみなす         | 必須                                      |
| `first`   | 最初に実行するまでの時間。`pause` より長くは待たない                                   | `0`（すぐに実行）                         |
| `retry`   | 失敗してから再試行するまでの時間。連続で失敗した回数を受け取り、時間を返す関数でもよい | `60000`。`pause` のほうが短ければ `pause` |
| `timeout` | 失敗とみなすまでの時間。過ぎると `signal` を中断する                                   | `pause` と同じ                            |

| 戻り値のメソッド | 説明                                                                   |
| ---------------- | ---------------------------------------------------------------------- |
| `now()`          | すぐに実行し、成功したかどうかを返す。実行中であれば、重ねて実行しない |
| `stop()`         | 繰り返しを終了し、実行中の処理を中断する                               |

`pause`、`retry`、`timeout` が 0 以下の場合は、`RangeError` を投げます。`task` の失敗はコンソールに出力され、例外にはなりません。

```ts
import { every } from '@okeru/pwa';

const news = every(
  10 * 60_000,
  async (signal) => {
    const answer = await fetch('/api/news', { signal });
    if (!answer.ok) throw new Error(`The server said ${answer.status}`);
    document.querySelector('#news')!.textContent = await answer.text();
  },
  { timeout: 20_000, retry: (failed) => Math.min(failed * 5000, 60_000) },
);
document.querySelector('#reload')?.addEventListener('click', () => void news.now());
```

### `createTask()`

```typescript
function createTask<Given extends unknown[], Result>(
  work: (signal: AbortSignal, ...given: Given) => Result,
): Task<Given, ValueOf<Awaited<Result>>>;

type Task<Given extends unknown[], Value> = {
  get: () => TaskState<Value>;
  subscribe: (listener: (state: TaskState<Value>) => void) => () => void;
  run: (...given: Given) => void;
  stop: () => void;
};

type TaskState<Value> = {
  isRunning: boolean;
  value: Value | undefined;
  error: Error | undefined;
};

type ValueOf<Result> =
  Result extends ReadableStream<infer Piece>
    ? Piece
    : Result extends AsyncIterable<infer Piece>
      ? Piece
      : Result;
```

時間のかかる処理の状態を管理し、[どのフレームワークでも表示できる](../../webview/rust.md#reactvuesvelte-で表示する)ようにします。`work` は、最初の引数に `signal`、続けて `run()` に渡した値を受け取ります。ストリームや非同期イテラブルを返すと、届いたものから順に `value` に入ります。

| 戻り値のメソッド      | 説明                                                                           |
| --------------------- | ------------------------------------------------------------------------------ |
| `get()`               | 現在の状態を返す                                                               |
| `subscribe(listener)` | 呼び出した時点と、変わるたびにリスナーを呼び出す。購読を解除する関数を返す     |
| `run(...given)`       | 処理を始める。実行中の処理は先に中断するため、古い結果があとから届くことはない |
| `stop()`              | 処理を中断する。`value` は残る                                                 |

| 状態の項目  | 説明                                                         |
| ----------- | ------------------------------------------------------------ |
| `isRunning` | 実行中かどうか                                               |
| `value`     | 最後に届いた結果。次の処理の実行中も残る。最初は `undefined` |
| `error`     | 最後の処理が失敗した理由。なければ `undefined`               |

`run()` は例外を投げません。失敗した理由は `error` に入ります。

```ts
import { createTask } from '@okeru/pwa';

const search = createTask(async (signal, words: string) => {
  const answer = await fetch(`/api/search?q=${encodeURIComponent(words)}`, { signal });
  return (await answer.json()) as string[];
});
search.subscribe(({ isRunning, value = [], error }) => {
  document.querySelector('#found')!.textContent = error?.message ?? value.join(', ');
  document.body.classList.toggle('is-busy', isRunning);
});
search.run('milk');
```

## 表示

### `toggleFullscreen()`

```typescript
function toggleFullscreen(): Promise<'on' | 'off' | 'refused' | 'unsupported'>;
```

ページの[全画面表示](../always-open.md#全画面で表示する)を切り替えます。ブラウザはそれ以外のタイミングでは拒否するため、クリックされたときに呼び出してください。現在の表示状態を `'on'` か `'off'` で返します。ブラウザが切り替えなかった場合は `'refused'`、iPhone のように対応していない環境では `'unsupported'` を返します。例外を投げることはありません。

```ts
import { toggleFullscreen } from '@okeru/pwa';

const button = document.querySelector<HTMLButtonElement>('#full')!;
button.addEventListener('click', async () => {
  button.hidden = (await toggleFullscreen()) === 'unsupported';
});
```

### `openedAsApp()`

```typescript
function openedAsApp(): boolean;
```

ページが、ブラウザのタブではなく、[アイコンから](../always-open.md#アプリとして開かれているかを判定する)、または `@okeru/webview` のウィンドウで開かれているかどうかを返します。ほかの処理は始めないため、`startPwa()` より前でも呼び出せます。

```ts
import { openedAsApp } from '@okeru/pwa';

document.body.classList.toggle('is-app', openedAsApp());
```
