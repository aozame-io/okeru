/**
 * okeru.config.ts のページに置く、設定のしかたの動画。押すまでは絵だけを読む。撮り直しは、@okeru/pwa が
 * `mise run site:film:settings`、@okeru/webview が `mise run site:film:webview:settings`。
 */
import type { StaticBlock } from '@najimu/docs';

import { ENGLISH, JAPANESE } from './locales';

export const drawSettingsFilm: StaticBlock = ({ base, path, language }) => {
  const isJapanese = language === 'ja';
  const guide = path.includes('webview/') ? 'webview' : 'pwa';
  const file = `${base}images/${isJapanese ? 'ja/' : ''}demo/${guide === 'pwa' ? 'settings' : 'webview-settings'}`;
  const label = (isJapanese ? JAPANESE : ENGLISH).settingsFilm[guide];
  return `<video class="okeru-film" src="${file}.mp4" poster="${file}.jpg" controls playsinline preload="none" width="1280" height="720" aria-label="${label}"></video>`;
};
