# 開いたままにするアプリ

壁の掲示板、カウンターのタブレット、数字を並べた画面などのための機能です。こういう画面はだれも読み直さず、間に端末が眠ります。[画面を点けたままにする](keep-awake.md)のと一緒に使ってください。どれも、サービスワーカーは動かしません。

## くり返す

```ts
import { every } from '@okeru/pwa';

const weather = every(30 * 60_000, async (signal) => {
  const answer = await fetch('/api/weather', { signal });
  if (!answer.ok) throw new Error(`The server said ${answer.status}`);
  document.querySelector('#weather')!.textContent = await answer.text();
});

document.querySelector('#reload')?.addEventListener('click', () => void weather.now());
```

まずすぐに 1 回動き、あとは決めた間隔（ミリ秒）でくり返します。

`setInterval()` は、端末が眠っている間は進まず、起きてから残りを数えます。一晩眠っていた画面には、前の日の天気が残ります。`every()` は時計で決めます。時刻が過ぎていれば、画面に戻ったときにすぐ、そうでなくても起きてから 1 分以内に動きます。

| オプション | 書かないとき                             | 働き                                 |
| ---------- | ---------------------------------------- | ------------------------------------ |
| `retry`    | 1 分。間隔がそれより短ければ、間隔と同じ | しくじってから、やり直すまでのミリ秒 |
| `timeout`  | 間隔と同じ                               | しくじったと決めるまでのミリ秒       |

- 渡した関数がエラーを投げたら、しくじったことになります。返事が思ったものでなければ、投げてください。理由はコンソールに出ます
- `timeout` が過ぎると、`signal` を渡した `fetch()` が止まり、`retry` のあとにやり直します
- 同時に 2 つは動きません
- `now()` はすぐに動かし、うまくいったかを返します。`stop()` はくり返しをやめます

ページを閉じている間は、何も動きません。

## 全画面にする

```ts
import { toggleFullscreen } from '@okeru/pwa';

document.querySelector('#full')?.addEventListener('click', async () => {
  const now = await toggleFullscreen();
  if (now === 'unsupported') console.log('This browser cannot do it');
});
```

今どうなったかが `'on'` か `'off'` で返ります。ブラウザがしなかったときは `'refused'`、iPhone のようにできない所では `'unsupported'` です。ブラウザは、人が押したときにしか全画面にしません。名前の違う、16.4 より前の Safari でも動くように書いてあります。

インストールしたアプリは、manifest に `"display": "fullscreen"` と書くと、Android では始めから全画面になります。

## アプリとして開いているか

```ts
import { openedAsApp } from '@okeru/pwa';

if (!openedAsApp()) console.log('Install the app to have it on the home screen');
```

アイコンから開いたときに `true` です。インストールのボタンには [`startPwa()`](install-button.md) を使ってください。そちらの `installed` は、たった今インストールしたタブでも `true` になります。

パソコンで、アプリを開いたときにはもう窓が全画面だった場合は、タブと見分けられず `false` になります。

## 端末の空き

```ts
import { askPersist, storageState } from '@okeru/pwa';

const { usage, quota, persisted } = await storageState();
console.log(`${usage} of ${quota} bytes`);
if (persisted === false) await askPersist();
```

端末がいっぱいになると、ブラウザはサイトが置いたものを消します。`askPersist()` は、消さないように頼み、聞いてもらえたかを返します。インストールしたアプリでは `startPwa()` がもう頼んでいます。ただし Firefox では本人に質問が出るので、頼みません。

ブラウザが答えないものは `undefined` です。数字は、ブラウザがわざとぼかした、おおよそのものです。
