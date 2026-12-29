# Code of your own in the service worker

`addToWorker: 'my-worker.js'` puts a script into the service worker. It is plain JavaScript in one file,
without `import`. Its listeners come first, so a `fetch` it answers does not reach okeru.
To choose a page by address, or to keep okeru away from one, [there are options](offline.md#choose-the-page-by-address).

```js
// my-worker.js
addEventListener('fetch', (event) => {
  if (new URL(event.request.url).pathname === '/hello.txt') {
    event.respondWith(new Response('hello'));
  }
});
```
