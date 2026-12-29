# オフラインで試す

自分で書いたコードがつながらなくても動くかは、試さないと分かりません。まず手で試し、そのあとテストにします。

## 手で試す

1. アプリをビルドして、そのビルドを `npx vite preview` などで配ります。`npm run dev` は、オフラインでは動きません
2. 1 回開いて、全部のファイルが届くまで少し待ちます
3. **サーバーを止めて**、ページを読み直します

サーバーを止めれば、答えられるのは端末だけになります。スマートフォンでは、公開したアプリを開いてから機内モードにします。

更新を見るには、文字を変えてもう一度ビルドし、2 回読み直します。1 回目は古い版、2 回目に新しい版が出ます（[更新](updates.md)）。

## Playwright で試す

Vite と Chromium で確かめた書き方です。

```sh
npm install -D @playwright/test
npx playwright install chromium
```

```ts
// playwright.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  use: { baseURL: 'http://localhost:4173' },
  webServer: { command: 'npm run build && npx vite preview', url: 'http://localhost:4173' },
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
npx playwright test
```

`navigator.serviceWorker.ready` は、最初に全部のファイルを残し終わるのを待ちます。okeru がビルドに入っていなければ終わらず、時間切れでテストが落ちます。

Playwright は、テストごとに空のブラウザで始めます。ほかのテストで残したものは見えません。

## CI で試す

テストと、ビルドのあとの [okeru doctor](doctor.md) を動かします。まちがいが見つかると、エラーで終わります。

```yaml
- run: npm run build
- run: npx okeru doctor
```
