# サービスワーカーに自分のコードを足す

`addToWorker: 'my-worker.js'` で、スクリプトをサービスワーカーに足せます。`import` を使わない、1 つのファイルの JavaScript です。先に動くので、ここで返事をした `fetch` は okeru に届きません。アドレスごとにページを選ぶことと、okeru に触らせないことは、[設定でできます](offline.md#アドレスごとにページを選ぶ)。

```js
// my-worker.js
addEventListener('fetch', (event) => {
  if (new URL(event.request.url).pathname === '/hello.txt') {
    event.respondWith(new Response('hello'));
  }
});
```
