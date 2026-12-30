# パソコンの情報

ウィンドウのページから、アプリを実行しているパソコンの情報を取得できます。ブラウザでは `undefined` か空の配列を返します。

| 関数                                            | `--allow` | 取得できる情報                           |
| ----------------------------------------------- | --------- | ---------------------------------------- |
| [`systemInfo()`](#os-の情報)                    |           | OS の種類とバージョン、CPU の種類        |
| [`deviceInfo()`](#パソコンの名前と-ip-アドレス) | `device`  | パソコンの名前と IP アドレス             |
| [`systemLoad()`](#負荷と空き容量)               | `load`    | CPU の使用率、メモリーとディスクの使用量 |
| [`openApps()`](#開いているアプリ)               | `apps`    | 開いているアプリと、最前面のアプリ       |

## OS の情報

`systemInfo()` は、アプリを実行している OS の情報を返します。OS によって案内する手順や使える機能が違うときに、表示を切り替えられます。

```ts
import { systemInfo } from '@okeru/webview/page';

const system = await systemInfo();
if (system?.os === 'macos') {
  console.log(system.name, system.version, system.cpu); // macOS 27.3 arm64
}
```

| プロパティ | 内容                                                                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `os`       | `'macos'`、`'windows'`、`'linux'` のいずれか                                                                                                     |
| `name`     | OS の名前。`macOS`、`Windows 11 Pro`、`Ubuntu` など                                                                                              |
| `version`  | OS のバージョン。`27.3`、`10.0.26200`、`24.04` など。Windows 11 も `10.0` で始まる。Arch Linux のようにバージョンのない Linux では空文字列       |
| `cpu`      | CPU の種類。Apple シリコンなどは `'arm64'`、Intel などは `'x64'`。別の CPU 向けのアプリを変換して実行している場合も、パソコンの CPU の種類になる |

- `--allow` の指定は必要ありません。パソコンの名前など、個人にかかわる情報は含みません
- WebView で特定の機能を使えるかどうかは、バージョンではなく、`'Notification' in window` のように機能の有無で判定してください

## パソコンの名前と IP アドレス

`--allow device` の指定が必要です。

```ts
import { deviceInfo } from '@okeru/webview/page';

const device = await deviceInfo();
console.log(device?.name); // Aoi's MacBook Air
console.log(device?.addresses); // ['192.168.1.5', '2001:db8::5']
```

- `addresses` は、接続しているネットワーク内での IPv4 と IPv6 のアドレスです。通信に使われるアドレスが先頭になります。ネットワークに接続していなければ、空の配列です。`127.0.0.1` や `fe80::…` のように、ほかの機器からの接続に使えないアドレスは含みません
- パソコンの名前にはユーザーの氏名が入っていることが多く、IP アドレスも個人の特定につながる場合があります。使う目的をユーザーに伝え、必要がなければ外部に送信しないでください

### インターネット側の IP アドレス

インターネットからは、ルーターなどの別の IP アドレスに見えるのが一般的です。このアドレスは外部のサーバーでなければ分からないので、自分のサーバーに `fetch` で問い合わせてください。そのサーバーは [`connect`](connect.md) に指定します。[Hono](https://hono.dev) を Bun で動かす場合は（`bun add hono @hono/bun`）、次のように書けます。

```ts
import { getConnInfo } from '@hono/bun';
import { Hono } from 'hono';
import { cors } from 'hono/cors';

const app = new Hono();
app.get('/ip', cors(), (c) => c.json({ address: getConnInfo(c).remote.address }));

export default app;
```

```ts
const answer = await fetch('https://api.example.com/ip');
const { address } = await answer.json();
```

[アプリのページ](in-the-window.md)からレスポンスを読み取るには、`cors()` による CORS の許可が必要です。サーバーの前にプロキシや CDN がある場合は、`X-Forwarded-For` などのヘッダーからユーザーの IP アドレスを取得してください。

## 負荷と空き容量

`--allow load` の指定が必要です。

```ts
import { systemLoad, onSystemLoad } from '@okeru/webview/page';

const load = await systemLoad();

const stop = onSystemLoad(
  ({ cpu, memory, disk }) => {
    console.log(`CPU: ${Math.round(cpu * 100)}%`);
    console.log(`Memory: ${memory.used} / ${memory.total}`);
    console.log(`Free on the disk: ${disk.total - disk.used}`);
  },
  { everyMs: 5000 },
);

stop();
```

- `systemLoad()` は、現在の値を 1 回だけ取得します。CPU の使用率を測るため、結果が返るまでに 0.5 秒かかります
- `onSystemLoad()` は、値を繰り返し取得します。間隔は `everyMs` にミリ秒で指定します。省略すると 2 秒、最短は 1 秒です。ウィンドウが非表示か最小化されている間は計測を止めるので、アプリ自身が負荷になるのを防げます
- `cpu` は、すべての CPU コアを合わせた使用率です。0 から 1 の値になります
- `memory` と `disk` の単位はバイトです。`memory.used` には、システムがいつでも解放できるメモリーを含みません。macOS では、アクティビティモニタの「使用済みメモリ」と同じ計算方法です
- `disk` は、ユーザーのホームフォルダーがあるディスクの値です。macOS の Finder は削除可能なデータの分も空き容量に含めるため、Finder の表示のほうが大きくなる場合があります

## 開いているアプリ

`--allow apps` の指定が必要です。

```ts
import { openApps } from '@okeru/webview/page';

const apps = await openApps();
const isBrowsing = apps.some(({ id }) => id === 'com.apple.Safari');
const front = apps.find(({ isFront }) => isFront);
```

| プロパティ | 内容                                                                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`       | OS がアプリを区別するための名前。macOS では `com.apple.Safari`、Windows では `chrome.exe`、Linux では `org.mozilla.firefox` など。判定に使う |
| `name`     | 表示用の名前。ユーザーの言語によって変わる場合がある                                                                                         |
| `isFront`  | 最前面のアプリかどうか。OS から取得できない場合は `undefined`                                                                                |

- 取得できるのは、macOS では Dock、Windows と Linux ではタスクバーに表示されるアプリです。自分のアプリも含みます。バックグラウンドだけで動いているプログラムは含みません
- ウィンドウのタイトルは、ファイル名や人の名前が入っていることがあるため、取得しません。ほかのアプリを終了したり操作したりすることもできません
- Wayland を使う Linux では、GNOME と KDE でだけアプリの一覧を取得でき、最前面のアプリは分かりません。実際のデスクトップ環境ではまだ確認していません
- 開いているアプリからは、ユーザーについて多くのことが分かります。取得する理由をユーザーに伝えてください
