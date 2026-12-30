/** どのカタログにも同じ、見本を出す前の用意 */
import './storage';
import { showPwa } from './pwa';

export const preview = {
  parameters: {
    layout: 'fullscreen',
    a11y: { test: 'error' },
    viewport: { defaultViewport: 'responsive' },
  },
  // 前の見本のものを残さない。見本ごとの beforeEach は、このあとに動く
  beforeEach: () => {
    localStorage.clear();
    showPwa();
  },
};
