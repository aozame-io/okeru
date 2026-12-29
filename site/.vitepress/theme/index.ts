/** VitePress の既定のテーマに、soroe のサイトと同じ色と書体、トップページの絵、404 の画面を足す */
import { useData, type DefaultTheme as Default, type Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme-without-fonts';
import { defineComponent, h, watch } from 'vue';

import window from '../../../docs/images/window.png';
import { LANGUAGE_KEY } from '../../firstLanguage';
import { ENGLISH, JAPANESE } from '../../locales';
import { Film } from './Film';
import { NotFound } from './NotFound';
import { PageCopy } from './PageCopy';

import '@najimu/theme/fonts.css';
import './style.css';

const Layout = defineComponent(() => {
  const { localeIndex, page } = useData<Default.Config>();
  // 言語を切り替えたら覚えて、次に来たときもその言語で開く（site/firstLanguage.ts）
  watch(localeIndex, (code) => {
    try {
      localStorage.setItem(LANGUAGE_KEY, code);
    } catch {
      // 保存を禁じているブラウザ
    }
  });

  /** パッケージのトップページの絵。@okeru/pwa の絵は、押すと紹介の動画になる（Film.ts） */
  const picture = () => {
    const words = (localeIndex.value === 'ja' ? JAPANESE : ENGLISH).picture;
    if (page.value.relativePath.endsWith('webview/index.md'))
      return h('div', { class: 'okeru-shot' }, [h('img', { src: window, alt: words.webview.alt })]);
    if (!page.value.relativePath.endsWith('pwa/index.md')) return undefined;
    return h(Film);
  };

  return () =>
    h(DefaultTheme.Layout, null, {
      'home-hero-after': picture,
      'doc-before': () => h(PageCopy),
      'not-found': () => h(NotFound),
    });
});

export default { extends: DefaultTheme, Layout } satisfies Theme;
