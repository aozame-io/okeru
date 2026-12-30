/** どのカタログにも同じ設定 */
import { readFileSync } from 'node:fs';

import type { UserConfig } from '@soroe/soroe';

const icon = readFileSync(new URL('../../../docs/images/icon.svg', import.meta.url), 'base64');

export const shared = {
  stories: ['**/*.stories.{ts,tsx}'],
  addons: ['@soroe/addon-a11y', '@soroe/soroe/addons/dark-mode'],
  // 本物の代わりは __mocks__/@okeru/pwa.ts（中身は shared/pwa.ts）
  mocks: ['@okeru/pwa'],
  // 実機チェックのアプリが、ビルドした時刻として読む（examples/check/vite.config.ts）
  define: { __BUILT__: JSON.stringify('2026-12-30T00:00:00.000Z') },
  favicon: `data:image/svg+xml;base64,${icon}`,
} satisfies UserConfig;
