# スリープの防止

`preventSleep()` は、ウィンドウを隠している間も**パソコン**がスリープしないようにします。ページの表示中に**画面**が消えなければよい場合は、[`keepAwake()`](../pwa/keep-awake.md) を使います。ブラウザでも動き、`allow` の指定も不要です。

動画の書き出し、大きなファイルの送信、音楽の再生などの間は、パソコンがスリープしないようにできます。プレゼンテーションの表示中などは、画面が消えないようにすることもできます。

```ts
import { preventSleep } from '@okeru/webview/page';

export async function work(task: () => Promise<void>) {
  const allowSleep = preventSleep();
  try {
    await task();
  } finally {
    allowSleep();
  }
}
```

| 呼び出し方                       | 自動スリープ | 画面の自動オフ |
| -------------------------------- | ------------ | -------------- |
| `preventSleep()`                 | 防ぐ         | 防がない       |
| `preventSleep({ screen: true })` | 防ぐ         | 防ぐ           |

```sh
bunx @okeru/webview --id io.example.app --allow awake
```

- 戻り値の関数を呼び出すまで有効です。アプリの複数の場所から同時に使えます。その場合は、それぞれの戻り値の関数をすべて呼び出すと解除されます
- ウィンドウを隠したり最小化したりしても有効です。ウィンドウを閉じたとき、ページを再読み込みしたとき、アプリが異常終了したときは、自動的に解除されます
- バッテリーの消費が増えるため、必要な間だけ使ってください
- ユーザーがメニューからスリープを選んだときや、ノートパソコンのふたを閉じたときのスリープは防げません
- モダンスタンバイに対応した Windows のノートパソコンでは、バッテリー駆動中、本来スリープする時刻から数分後に解除されることがあります
- Linux では、GNOME や KDE などのデスクトップ環境の機能を使います。対応する機能がない環境では、次に説明する状態が `'unsupported'` になります
- ブラウザでは、`{ screen: true }` を指定すると、[`keepAwake()`](../pwa/keep-awake.md) と同じように画面が消えるのを防ぎます。`screen` を指定しない場合に相当する機能はブラウザにないため、状態は `'unsupported'` になります

## 有効になったかどうかを確認する

`onChange` で状態を受け取れます。状態の名前は `keepAwake()` と同じです。

```ts
import { preventSleep } from '@okeru/webview/page';

preventSleep({
  screen: true,
  onChange(state) {
    document.body.classList.toggle('stays-on', state === 'on');
  },
});
```

| 状態            | 意味                                        |
| --------------- | ------------------------------------------- |
| `'on'`          | スリープを防いでいる                        |
| `'refused'`     | 現在は、OS またはブラウザに許可されていない |
| `'unsupported'` | この OS またはブラウザは対応していない      |

`--allow awake` を指定していないアプリでは、`preventSleep()` は `NotAllowedError` の例外を投げます。

## Web 標準の機能で画面だけを点灯したままにする

Web 標準の `navigator.wakeLock` と、[`@okeru/pwa` の `keepAwake()`](../pwa/keep-awake.md) も、ブラウザと同じように使えます。`--allow` の指定は不要です。ただし、ウィンドウを隠している間は無効になります。また、macOS と Linux では、ユーザーがクリックするかキーを押すまで有効になりません。
