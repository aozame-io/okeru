# Cache API responses

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default {
  plugins: [
    okeru({
      keep: {
        '/api/articles/*': 'network-first',
        'https://images.example.com/*': { how: 'cache-first', days: 7, entries: 50 },
      },
    }),
  ],
};
```

| Word                     | What happens                                                            | For                              |
| ------------------------ | ----------------------------------------------------------------------- | -------------------------------- |
| `network-first`          | asks the network, and gives the copy without one or after 5 seconds     | most answers of an API           |
| `stale-while-revalidate` | gives the copy at once, and renews it for the next time                 | what may be a little old         |
| `cache-first`            | asks once, and then gives the copy for 30 days, or the `days` you wrote | what never changes at an address |

With `stale-while-revalidate`, the page can hear that the new answer is another one:

```ts
import { onChanged } from '@okeru/pwa';

onChanged((url) => {
  console.log(`${url} has changed. Load it again to show it`);
});
```

> [!WARNING]
> In an app where people sign in, a kept answer can be about one person, and okeru cannot always see that.
> Read [Signing in](signing-in.md) before you write `keep`.

Good to know:

- What the page asked for **before the service worker had started** is not kept. On the very first visit that
  is nearly everything, so the answers are there from the second visit on
- Only answers with status 200 are kept, and never those marked `Cache-Control: no-store`
- Give an `<img>` of another site the attribute `crossorigin`, if that site allows it. The browser hides the
  answer otherwise, so it is asked for again each time and counts as several megabytes
