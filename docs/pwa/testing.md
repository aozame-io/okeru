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

## In CI

Run [okeru doctor](doctor.md) after the build, and your test too. The doctor ends with an error when it finds a mistake:

```yaml
- run: bun run build
- run: bunx okeru doctor
```
