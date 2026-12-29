/**
 * 題名の上の「ページをコピー」。画面の文字ではなく、コードと表の入った Markdown（site/llms.ts がビルドの最後に書く）を渡す。
 * site:dev には Markdown が無いので、`mise run site:build` のあとで試す。
 */
import { useData, withBase } from 'vitepress';
import { computed, defineComponent, h, onMounted, onUnmounted, ref, watch } from 'vue';

import { ENGLISH, JAPANESE } from '../../locales';

/** 「コピーしました」を出しておく長さ */
const SHOWN = 2500;

async function read(url: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(String(response.status));
  return new Blob([await response.text()], { type: 'text/plain' });
}

/** target は、VitePress にサイトの中のページと思わせないため */
const link = (to: string, text: string) => h('a', { href: to, target: '_blank' }, text);

export const PageCopy = defineComponent(() => {
  const { localeIndex, page } = useData();
  const state = ref<'copied' | 'refused'>();
  const isOpen = ref(false);
  const root = ref<HTMLElement>();
  const toggle = ref<HTMLButtonElement>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const place = computed(
    () => /^(?<folder>(?:ja\/)?(?<name>pwa|webview)\/)/u.exec(page.value.relativePath)?.groups,
  );
  const reset = (): void => {
    clearTimeout(timer);
    state.value = undefined;
    isOpen.value = false;
  };
  watch(() => page.value.relativePath, reset);

  const run = async (copy: () => Promise<void>): Promise<void> => {
    reset();
    try {
      await copy();
      state.value = 'copied';
      timer = setTimeout(reset, SHOWN);
    } catch {
      state.value = 'refused';
    }
  };

  const closeOutside = ({ target }: Event): void => {
    if (target instanceof Node && root.value?.contains(target) !== true) isOpen.value = false;
  };
  const closeByKey = ({ key }: KeyboardEvent): void => {
    if (key !== 'Escape' || !isOpen.value) return;
    isOpen.value = false;
    toggle.value?.focus();
  };
  onMounted(() => {
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
  });
  onUnmounted(() => {
    clearTimeout(timer);
    document.removeEventListener('pointerdown', closeOutside);
    document.removeEventListener('focusin', closeOutside);
  });

  return () => {
    const { folder, name } = place.value ?? {};
    if (folder === undefined || name === undefined) return undefined;
    const words = (localeIndex.value === 'ja' ? JAPANESE : ENGLISH).markdown;
    const href = withBase(`/${page.value.relativePath}`);
    // 読み終わる前に渡す。Safari は、待ったあとの書き込みを、押したものと見なさない
    const copyPage = (): Promise<void> =>
      navigator.clipboard.write([new ClipboardItem({ 'text/plain': read(href) })]);
    const copyLink = (): Promise<void> =>
      navigator.clipboard.writeText(new URL(href, location.href).href);
    return h('div', { class: 'okeru-copy', ref: root, onKeydown: closeByKey }, [
      h('span', { role: 'status', class: 'okeru-copy-state' }, state.value && words[state.value]),
      h('div', { class: 'okeru-copy-buttons' }, [
        h('button', { type: 'button', onClick: () => run(copyPage) }, [
          h('span', { class: ['okeru-copy-icon', state.value === 'copied' && 'is-copied'] }),
          words.copy,
        ]),
        h(
          'button',
          {
            type: 'button',
            ref: toggle,
            'aria-label': words.more,
            'aria-expanded': isOpen.value,
            'aria-controls': 'okeru-copy-menu',
            onClick: () => {
              isOpen.value = !isOpen.value;
            },
          },
          h('span', { class: 'vpi-chevron-down' }),
        ),
      ]),
      h('div', { id: 'okeru-copy-menu', class: 'okeru-copy-menu', hidden: !isOpen.value }, [
        link(href, words.open),
        h('button', { type: 'button', onClick: () => run(copyLink) }, words.link),
        link(withBase(`/${folder}llms.txt`), words.all.replace('{package}', `@okeru/${name}`)),
      ]),
    ]);
  };
});
