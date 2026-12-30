# オフライン動作のテスト

自分で書いたコードがオフラインで動くかどうかは、実際に試さなければ分かりません。まず手動で確認し、そのあとで自動テストにします。

## 手動で確認する

1. アプリをビルドし、`bunx vite preview` などで配信します。`bun run dev` はオフラインでは動きません
2. ページを一度開き、すべてのファイルのダウンロードが終わるまで少し待ちます
3. **サーバーを止めて**、ページを再読み込みします

サーバーを止めれば、表示されるものはすべて端末のキャッシュから返されたものになります。スマートフォンでは、公開したアプリを開いてから機内モードに切り替えます。

更新の動作を確認するには、文字を変えてもう一度ビルドし、ページを 2 回再読み込みします。1 回目は古いバージョン、2 回目は新しいバージョンが表示されます（[更新](updates.md)）。

## Playwright でテストする

次のコードは、Vite と Chromium で動作を確認しています。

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

`navigator.serviceWorker.ready` で、初回のキャッシュが完了するのを待ちます。ビルドに okeru が組み込まれていない場合、`ready` はいつまでも完了せず、テストはタイムアウトして失敗します。

Playwright は、テストごとに何も保存されていないブラウザを起動します。ほかのテストでキャッシュされたデータの影響は受けません。

## MSW でサーバーをモックする

[MSW](https://mswjs.io)（Mock Service Worker）を使うと、ページからのリクエストに、サーバーの代わりにモックのレスポンスを返せます。okeru と一緒に使うための設定は要りません。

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

if (import.meta.env.DEV || import.meta.env.MODE === 'mock') {
  const { worker } = await import('./mocks');
  await worker.start();
}
startPwa();
```

`bun run dev` では、いつもモックが動きます。オフラインでの表示や更新も一緒に試すには、`mock` モードでビルドします。

```sh
bunx vite build --mode mock
bunx vite preview
```

ブラウザでは、1 つのスコープ（フォルダー）に登録できるサービスワーカーは 1 つだけです。そこで okeru は、MSW を含むビルドの `mockServiceWorker.js` に自分の処理を追加し、1 つのサービスワーカーで両方を動かします。リクエストは先に MSW が受け取り、モックしないものだけを okeru に渡します。このため、モックのレスポンスが okeru のキャッシュに残ることはありません。

### 本番のビルドに MSW を入れない

上の例のように条件を付けてインポートすると、`bunx vite build` で作る本番のビルドには、モックも MSW も含まれません。ユーザーに配信する `sw.js` に MSW の処理が入ることは、どのビルドでもありません。

条件を付け忘れた場合に備えて、okeru も確認します。

- ビルドに MSW が含まれていると、そのファイル名とともに警告を表示します
- [okeru doctor](doctor.md) は、ビルドしたフォルダーに MSW が含まれていると警告し、公開したアプリに含まれているとエラーにします

`msw init` が `public` に置いた `mockServiceWorker.js` は、本番のビルドにもコピーされます。このファイルは、ページが MSW を起動しない限り使われません。

### 注意点

- 上の例のように `worker.start()` の完了を待つか、先に `startPwa()` を呼び出してください。どちらの順番でも、開発サーバーとビルドの両方で動きます
- 開発サーバーでは、MSW が動いているページで okeru のサービスワーカーは動きません。通知も、上のようにビルドして試してください
- 新しいビルドへの切り替えは、MSW が起動する瞬間と重ならないように、2 秒ほど遅らせます。その間にページを移動した場合、ページそのもの（HTML）へのリクエストはモックされません
- okeru はファイル名で MSW を見分けるため、`mockServiceWorker.js` という名前は変えないでください。ビルドに含まれていても、ユーザーの端末にはキャッシュしません

MSW 2 と 3、Vite、Chromium の組み合わせで動作を確認しています。`@okeru/webview` のウィンドウでも [MSW を使えます](../webview/testing.md#msw-でサーバーをモックする)。

## CI でテストする

ビルドのあとに [okeru doctor](doctor.md) を実行します。問題が見つかるとエラーで終了します。Playwright のテストを CI で実行する場合も、ビルドのあとに実行してください。

```yaml
- run: bun run build
- run: bunx okeru doctor
```
