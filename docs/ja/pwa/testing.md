# オフライン動作のテスト

自分で書いたコードがオフラインで動くかどうかは、実際に試さなければ分かりません。まず手動で確認し、そのあとで自動テストにします。

## 手動で確認する

1. アプリをビルドし、`npx vite preview` などで配信します。`npm run dev` はオフラインでは動きません
2. ページを一度開き、すべてのファイルのダウンロードが終わるまで少し待ちます
3. **サーバーを止めて**、ページを再読み込みします

サーバーを止めれば、表示されるものはすべて端末のキャッシュから返されたものになります。スマートフォンでは、公開したアプリを開いてから機内モードに切り替えます。

更新の動作を確認するには、文字を変えてもう一度ビルドし、ページを 2 回再読み込みします。1 回目は古いバージョン、2 回目は新しいバージョンが表示されます（[更新](updates.md)）。

## Playwright でテストする

次のコードは、Vite と Chromium で動作を確認しています。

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

`navigator.serviceWorker.ready` で、初回のキャッシュが完了するのを待ちます。ビルドに okeru が組み込まれていない場合、`ready` はいつまでも完了せず、テストはタイムアウトして失敗します。

Playwright は、テストごとに何も保存されていないブラウザを起動します。ほかのテストでキャッシュされたデータの影響は受けません。

## CI でテストする

ビルドのあとに [okeru doctor](doctor.md) を実行します。問題が見つかるとエラーで終了します。上のテストを CI で実行する場合も、ビルドのあとに実行してください。

```yaml
- run: npm run build
- run: npx okeru doctor
```
