/** VitePress の既定のテーマに、soroe のサイトと同じ色と書体、トップページの絵、404 の画面を足す */
import { useData, withBase, type DefaultTheme as Default, type Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme-without-fonts';
import { defineComponent, h, watch } from 'vue';

import dark from '../../../docs/images/samples-dark.png';
import light from '../../../docs/images/samples-light.png';
import { LANGUAGE_KEY } from '../../firstLanguage';
import { ENGLISH, JAPANESE } from '../../locales';
import { DEMO_DIR } from '../../meta';
import { NotFound } from './NotFound';

import '@najimu/theme/fonts.css';
import './style.css';

const Layout = defineComponent(() => {
  const { localeIndex } = useData<Default.Config>();
  // 言語を切り替えたら覚えて、次に来たときもその言語で開く（site/firstLanguage.ts）
  watch(localeIndex, (code) => {
    try {
      localStorage.setItem(LANGUAGE_KEY, code);
    } catch {
      // 保存を禁じているブラウザ
    }
  });

  /** 押すと、写っているアプリの実物が開く */
  const picture = () => {
    const { alt, open } = (localeIndex.value === 'ja' ? JAPANESE : ENGLISH).picture;
    return h('a', { class: 'okeru-shot', href: withBase(`/${DEMO_DIR}/`), target: '_self' }, [
      h('img', { class: 'okeru-shot-light', src: light, alt, width: 1280, height: 800 }),
      h('img', { class: 'okeru-shot-dark', src: dark, alt, width: 1280, height: 800 }),
      h('span', { class: 'okeru-shot-label' }, open),
    ]);
  };

  return () =>
    h(DefaultTheme.Layout, null, {
      'home-hero-after': picture,
      'not-found': () => h(NotFound),
    });
});

export default { extends: DefaultTheme, Layout } satisfies Theme;
