/** 整形の設定。値は config/oxfmt.json（soroe と共通）。JSON の設定には extends が無く、書いても黙って無視されるので .ts で読む */
import shared from './config/oxfmt.json';

export default {
  ...shared,
  ignorePatterns: [
    '**/node_modules',
    'e2e/.out',
    'site/.vitepress/cache',
    'site/.vitepress/dist',
    '**/dist',
    'examples/.site',
    '**/.astro',
    'test-results',
    'src/workerSource.ts',
  ],
};
