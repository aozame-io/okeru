import { defineConfig } from '@playwright/test';

// クラウドの環境には、Playwright の版と合わせた Chromium がもう入っている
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
  use: {
    browserName: 'chromium',
    launchOptions: executablePath === undefined ? {} : { executablePath },
  },
});
