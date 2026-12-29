# Pages your server draws

Name the pages that open again once they were seen. The newest 50 stay, for up to 30 days:

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru({ visited: ['/articles/*'] })] };
```

With a network, these pages always come from the server. Without one, `copied` says how old the shown copy is:

```ts
import { startPwa } from '@okeru/pwa';

startPwa().subscribe(({ copied }) => {
  if (copied !== undefined) console.log(`A copy from ${copied.toLocaleString()}`);
});
```

> [!WARNING]
> Name only pages that are the same for everyone. For the others, read [Signing in](signing-in.md).

A page marked `no-store` is never kept. Next.js marks the pages it draws for each request that way, so
those do not open without a network.
