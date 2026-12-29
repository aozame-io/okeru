# 開いたままにするアプリ

壁に設置した掲示板、カウンターのタブレット、ダッシュボードなど、開いたままにするアプリに役立つ関数を紹介します。このような画面は誰も再読み込みせず、途中で端末がスリープすることもあります。[画面のスリープを防ぐ](keep-awake.md)機能と組み合わせて使ってください。ここで紹介する関数は `startPwa()` を呼び出さなくても使え、サービスワーカーも起動しません。

## 処理を繰り返す

```ts
import { every } from '@okeru/pwa';

const weather = every(30 * 60_000, async (signal) => {
  const answer = await fetch('/api/weather', { signal });
  if (!answer.ok) throw new Error(`The server said ${answer.status}`);
  document.querySelector('#weather')!.textContent = await answer.text();
});

document.querySelector('#reload')?.addEventListener('click', () => void weather.now());
```

処理はすぐに 1 回実行され、その後は指定した間隔（ミリ秒）で繰り返されます。

`setInterval()` は端末のスリープ中に止まり、復帰後に残りの時間から再開します。そのため、一晩スリープしていたページには、前日の天気が表示されたままになります。`every()` は時刻をもとに判断します。予定の時刻を過ぎていれば、ページが再び表示された時点ですぐに、またはスリープからの復帰後 1 分以内に実行します。

| オプション | 省略時の値                                  | 内容                                                                                 |
| ---------- | ------------------------------------------- | ------------------------------------------------------------------------------------ |
| `first`    | すぐに実行                                  | 最初に実行するまでの時間（ミリ秒）。実行間隔より長くは待たない。負の値ならすぐに実行 |
| `retry`    | 1 分。実行間隔が 1 分より短い場合は実行間隔 | 失敗してから再試行するまでの時間（ミリ秒）、またはそれを返す関数                     |
| `timeout`  | 実行間隔と同じ                              | 失敗とみなすまでの時間（ミリ秒）                                                     |

- 渡した関数が例外を投げると、失敗とみなします。期待どおりのレスポンスでなかった場合は例外を投げてください。失敗の理由はコンソールに出力されます
- `timeout` を過ぎると、`signal` を渡した `fetch()` を中断し、`retry` の時間が過ぎてから再試行します
- 同時に 2 つ以上実行されることはありません
- `now()` は処理をすぐに実行し、成功したかどうかを返します。`stop()` は繰り返しを終了します

ページを閉じている間は、何も実行されません。

前回保存したデータがまだ新しければ、すぐに取得し直す必要はありません。また、サーバーが停止しているときは、再試行の間隔を空けたほうが負荷を抑えられます。

```ts
import { every } from '@okeru/pwa';

const pause = 30 * 60_000;
const savedAt = Number(localStorage.getItem('weather-at'));
const load = async (signal: AbortSignal) => {
  const answer = await fetch('/api/weather', { signal });
  if (!answer.ok) throw new Error(`The server said ${answer.status}`);
  localStorage.setItem('weather', await answer.text());
  localStorage.setItem('weather-at', String(Date.now()));
};
every(pause, load, {
  // What was kept is still new: wait until it is not
  first: savedAt + pause - Date.now(),
  // First after 20 seconds, then every 5 minutes
  retry: (failed) => (failed === 1 ? 20_000 : 5 * 60_000),
});
```

`retry` の関数には、連続で失敗した回数が渡されます。最初の失敗では 1 です。一度成功すると、数え直します。

## 全画面で表示する

```ts
import { toggleFullscreen } from '@okeru/pwa';

document.querySelector('#full')?.addEventListener('click', async () => {
  const now = await toggleFullscreen();
  if (now === 'unsupported') console.log('This browser cannot do it');
});
```

戻り値は、現在の表示状態を示す `'on'` または `'off'` です。ブラウザが切り替えなかった場合は `'refused'`、iPhone のように対応していない環境では `'unsupported'` を返します。ブラウザが全画面表示に切り替えるのは、ユーザーがクリックしたときだけです。API の名前が異なる 16.4 より前の Safari でも動きます。

Android では、マニフェストに `"display": "fullscreen"` を指定すると、インストールしたアプリを最初から全画面で表示できます。

## アプリとして開かれているかを判定する

```ts
import { openedAsApp } from '@okeru/pwa';

if (!openedAsApp()) console.log('Install the app to have it on the home screen');
```

アイコンから開かれたときに `true` を返します。インストールボタンの表示を切り替えるには、[`startPwa()`](install-button.md) を使ってください。`startPwa()` の `installed` は、インストールした直後のタブでも `true` になります。

パソコンでは、アプリを開いた時点でウィンドウがすでに全画面だった場合、タブと区別できないため `false` を返します。

## 端末のストレージ

```ts
import { askPersist, storageState } from '@okeru/pwa';

const { usage, quota, persisted } = await storageState();
console.log(`${usage} of ${quota} bytes`);
if (persisted === false) await askPersist();
```

端末の空き容量が不足すると、ブラウザはサイトが保存したデータを削除します。`askPersist()` は、このサイトのデータを削除しないようブラウザに要求し、認められたかどうかを返します。インストールしたアプリでは、`startPwa()` が自動で要求します。ただし Firefox では、ユーザーに確認が表示されるため、自動では要求しません。

ブラウザが情報を提供しない項目は `undefined` になります。数値は、ブラウザが意図的に精度を落とした概算値です。
