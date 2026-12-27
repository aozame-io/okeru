/** 無いページを開いたときの画面。絵は Najimu のもので、文は VitePress の notFound（site/locales.ts） */
import { errorArtSvg } from '@najimu/ui/dom';
import { useData, withBase, type DefaultTheme } from 'vitepress';
import { defineComponent, h } from 'vue';

export const NotFound = defineComponent(() => {
  const { theme, site, localeIndex } = useData<DefaultTheme.Config>();
  return () => {
    const words = theme.value.notFound;
    const home = site.value.locales[localeIndex.value]?.link ?? '/';
    return h('div', { class: 'okeru-not-found' }, [
      // 決まった文字列で、外から来る値は入らない
      h('div', { class: 'okeru-not-found-art', innerHTML: errorArtSvg('notFound') }),
      h('p', { class: 'okeru-not-found-code' }, '404'),
      h('h1', { class: 'okeru-not-found-title' }, words?.title ?? 'Page not found'),
      h(
        'p',
        { class: 'okeru-not-found-text' },
        words?.quote ?? 'The link may have changed, or the page has been removed.',
      ),
      h(
        'a',
        { class: 'okeru-not-found-link', href: withBase(home) },
        words?.linkText ?? 'Back to the top page',
      ),
    ]);
  };
});
