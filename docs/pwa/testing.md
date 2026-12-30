# Test it offline

Whether your own code works without a network, only trying it shows. Do it by hand first, and then let a test do it.

## By hand

1. Build the app and serve the build, such as with `bunx vite preview`. `bun run dev` never works offline
2. Open it once, and wait a moment until every file has arrived
3. **Stop the server** and reload the page

With the server stopped, only the device is left to answer. On a phone, open the published app and turn on flight mode.

To see an update: change a word, build again, and reload twice. The first time shows the old version, the second time the new one ([Updates](updates.md)).

## With Playwright

This was tried with Vite and Chromium.

```sh
bun add -d @playwright/test
bunx playwright install chromium
```

```ts
// playwright.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  use: { baseURL: 'http://localhost:4173' },
  webServer: { command: 'bun run build && bunx vite preview', url: 'http://localhost:4173' },
});
```

```ts
// tests/offline.spec.ts
import { expect, test } from '@playwright/test';

test('opens without a network', async ({ page, context }) => {
  await page.goto('/');
  // Every file is on the device by then
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('h1')).toBeVisible();
});
```

```sh
bunx playwright test
```

`navigator.serviceWorker.ready` waits for the first visit to finish. If okeru is not in the build, it never comes, and the test fails after its time.

Playwright starts each test with an empty browser, so a test does not see what another one kept.

## Without your server, with MSW

[MSW](https://mswjs.io) (Mock Service Worker) answers the requests of the page in place of your server. It works together with okeru, and there is nothing to set:

```sh
bun add -d msw
bunx msw init public
```

```ts
// src/mocks.ts
import { http, HttpResponse } from 'msw';
import { setupWorker } from 'msw/browser';

export const worker = setupWorker(http.get('/api/notes', () => HttpResponse.json(['milk'])));
```

```ts
// src/main.ts
import { startPwa } from '@okeru/pwa';

if (import.meta.env.DEV) {
  const { worker } = await import('./mocks');
  await worker.start();
}
startPwa();
```

Browsers allow one service worker in a folder, and MSW has one of its own. While it answers the page, okeru leaves the place to it. As soon as a page does not start MSW, okeru's is back.

- Wait for `worker.start()`, as above, or call `startPwa()` first. Both work, in the development server and in a build
- What needs the service worker of okeru, such as opening offline, updates and notifications, does not work while MSW answers. Test that with a build that does not start MSW
- Keep the name `mockServiceWorker.js`, by which okeru knows it. When it is in your build, okeru does not keep it on people's devices

This was tried with MSW 2 and 3, Vite and Chromium. In the window of `@okeru/webview`, [MSW works too](../webview/testing.md#without-your-server-with-msw).

## In CI

Run [okeru doctor](doctor.md) after the build, and your test too. The doctor ends with an error when it finds a mistake:

```yaml
- run: bun run build
- run: bunx okeru doctor
```
