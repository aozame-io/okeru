import { defineConfig } from '@playwright/test';

// クラウドの環境には、Playwright の版と合わせた Chromium がもう入っている
const executablePath = process.env['CHROMIUM'];

export default defineConfig({
  testDir: '.',
  outputDir: '../test-results',
  forbidOnly: process.env['CI'] !== undefined,
  reporter: 'list',
  fullyParallel: true,
  timeout: 12_000,
  use: {
    browserName: 'chromium',
    launchOptions: executablePath === undefined ? {} : { executablePath },
  },
});
