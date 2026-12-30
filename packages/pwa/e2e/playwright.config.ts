import { defineConfig } from '@playwright/test';

// クラウドの環境には Chromium がもう入っている。その場所を CHROMIUM で渡す
const executablePath = process.env['CHROMIUM'];

// 既定の headless shell はインストールの条件を調べず、いつも「問題なし」と返す。本物の Chromium を使う
const chromium = {
  browserName: 'chromium',
  ...(executablePath === undefined
    ? { channel: 'chromium' }
    : { launchOptions: { executablePath } }),
} as const;

/** `worker` と WebKit・Firefox では動かさないもの */
const OTHERS = [
  'apps.spec.ts',
  'rust.spec.ts',
  'state.spec.ts',
  'moving.spec.ts',
  'movingNext.spec.ts',
  'examples.spec.ts',
  'msw.spec.ts',
];

/** 乗り換えの試験（moving.spec.ts）。アプリのビルドは 1 回だけで、どのブラウザも同じものを使う */
const moving = {
  testMatch: 'moving.spec.ts',
  dependencies: ['moving-build'],
  timeout: 30_000,
  expect: { timeout: 10_000 },
};

export default defineConfig({
  testDir: '.',
  // install.test.ts は bun test で動かす
  testMatch: '*.spec.ts',
  outputDir: '../test-results',
  forbidOnly: process.env['CI'] !== undefined,
  reporter: 'list',
  fullyParallel: true,
  projects: [
    {
      name: 'worker',
      testIgnore: [...OTHERS, 'mswTogether.spec.ts'],
      timeout: 12_000,
      use: chromium,
    },
    // Playwright の WebKit は Safari と同じエンジンだが、Safari そのものでも iPhone でもない
    ...(['webkit', 'firefox'] as const).map((browserName) => ({
      name: browserName,
      testIgnore: OTHERS,
      timeout: 30_000,
      use: { browserName },
    })),
    // 依存を入れてビルドするので長い
    {
      name: 'apps',
      testMatch: [
        'apps.spec.ts',
        'rust.spec.ts',
        'state.spec.ts',
        'movingNext.spec.ts',
        'msw.spec.ts',
        'mswTogether.spec.ts',
      ],
      timeout: 120_000,
      expect: { timeout: 10_000 },
      use: chromium,
    },
    { name: 'moving-build', testMatch: 'moving.setup.ts', timeout: 120_000 },
    { ...moving, name: 'moving', use: chromium },
    { ...moving, name: 'moving-webkit', use: { browserName: 'webkit' } },
    { ...moving, name: 'moving-firefox', use: { browserName: 'firefox' } },
    // `mise run examples` が先にビルドしておく
    { name: 'examples', testMatch: 'examples.spec.ts', timeout: 30_000, use: chromium },
  ],
});
