# 画面を点けたままにする

タイマー、レシピ、楽譜などに使います。

```ts
import { keepAwake } from '@okeru/pwa';

const stop = keepAwake();
setTimeout(stop, 10 * 60_000);
```

画面が隠れると、ブラウザは点けておくのをやめます。`keepAwake()` は、返ってきた関数を呼ぶまで、画面に戻るたびに頼み直します。電池が少ないときはブラウザが断ることがあり、そのときは何も起きません。
