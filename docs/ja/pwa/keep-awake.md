# 画面を点けたままにする

タイマー、レシピ、楽譜などに使います。

```ts
import { keepAwake } from '@okeru/pwa';

const stop = keepAwake();
setTimeout(stop, 10 * 60_000);
```

画面が隠れると、ブラウザは点けておくのをやめます。`keepAwake()` は、返ってきた関数を呼ぶまで、画面に戻るたびに頼み直します。

## うまくいったかを知る

電池が少ないときはブラウザが断ることがあり、古いブラウザではそもそもできません。`onChange` で分かるので、画面で知らせられます。

```ts
import { keepAwake } from '@okeru/pwa';

keepAwake({
  onChange: (state) => {
    if (state === 'refused') console.log('The screen may go off. Is the battery low?');
  },
});
```

| `state`         | 意味                                                               |
| --------------- | ------------------------------------------------------------------ |
| `'on'`          | 点いたままになる                                                   |
| `'off'`         | ブラウザがやめた。たいていは画面が隠れたため。画面に戻ると頼み直す |
| `'refused'`     | ブラウザが断った。一度ほかの画面に移って戻ると頼み直す             |
| `'unsupported'` | このブラウザではできない                                           |
