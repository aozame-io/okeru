# サービスワーカーに独自のコードを追加する

`addToWorker: 'my-worker.js'` と指定すると、独自のスクリプトをサービスワーカーに追加できます。スクリプトは、`import` を使わずに 1 つのファイルに書いた JavaScript にします。追加したリスナーは okeru より先に実行されるため、このスクリプトがレスポンスを返した `fetch` は okeru では処理されません。URL ごとにページを指定する場合や、サービスワーカーの対象から URL を外す場合は、[専用のオプション](offline.md#url-ごとに表示するページを指定する)があります。

```js
// my-worker.js
addEventListener('fetch', (event) => {
  if (new URL(event.request.url).pathname === '/hello.txt') {
    event.respondWith(new Response('hello'));
  }
});
```
