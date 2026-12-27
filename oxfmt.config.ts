/** 整形の設定。決まりは @aozame/dev-tools（aozame-io のリポジトリで共通）。JSON の設定には extends が無く、書いても黙って無視されるので .ts で読む */
import shared from '@aozame/dev-tools/oxfmt';

export default {
  ...shared,
  ignorePatterns: [
    '**/node_modules',
    'packages/pwa/e2e/.out',
    'site/.vitepress/cache',
    'site/.vitepress/dist',
    '**/dist',
    'packages/webview/host/target',
    'examples/.site',
    '**/.astro',
    '**/test-results',
    'packages/pwa/src/workerSource.ts',
  ],
};
