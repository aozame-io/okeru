import { defineConfig } from '@playwright/test';

// クラウドの環境には Chromium がもう入っている。その場所を CHROMIUM で渡す
const executablePath = process.env['CHROMIUM'];

export default defineConfig({
  testDir: '.',
  outputDir: '../test-results',
  forbidOnly: process.env['CI'] !== undefined,
  reporter: 'list',
  fullyParallel: true,
  projects: [
    { name: 'worker', testIgnore: 'apps.spec.ts', timeout: 12_000 },
    // 依存を入れてビルドするので長い
    { name: 'apps', testMatch: 'apps.spec.ts', timeout: 120_000, expect: { timeout: 10_000 } },
  ],
  // 既定の headless shell はインストールの条件を調べず、いつも「問題なし」と返す。本物の Chromium を使う
  use: {
    browserName: 'chromium',
    ...(executablePath === undefined
      ? { channel: 'chromium' }
      : { launchOptions: { executablePath } }),
  },
});
