/**
 * @okeru/pwa のトップページの、紹介の動画（docs/images/demo/about.mp4 と、訳の同じ名前）。撮り直しは `mise run site:film`。
 * 押すまでは絵だけを出し、動画は読み込まない。作りは soroe のサイトに合わせてある。
 */
import { useData } from 'vitepress';
import { defineComponent, h, nextTick, ref, watch } from 'vue';

import english from '../../../docs/images/demo/about.mp4';
import japanese from '../../../docs/images/ja/demo/about.mp4';
import dark from '../../../docs/images/samples-dark.png';
import light from '../../../docs/images/samples-light.png';
import { ENGLISH, JAPANESE } from '../../locales';

export const Film = defineComponent(() => {
  const { localeIndex } = useData();
  const playing = ref(false);
  const video = ref<HTMLVideoElement>();
  // 言語を切り替えたら、その言語の動画を初めから見られるように、絵に戻す
  watch(localeIndex, () => {
    playing.value = false;
  });
  const play = async (): Promise<void> => {
    playing.value = true;
    await nextTick();
    // 押したボタンが無くなるので、キーボードの位置を動画に移す
    video.value?.focus();
    // 始まらないブラウザでも、再生のボタンは残る
    await video.value?.play().catch(() => undefined);
  };
  return () => {
    const ja = localeIndex.value === 'ja';
    const { alt, watch: label } = (ja ? JAPANESE : ENGLISH).picture.pwa;
    return h('div', { class: 'okeru-shot' }, [
      playing.value
        ? h('video', {
            ref: video,
            src: ja ? japanese : english,
            controls: true,
            width: 1280,
            height: 720,
            playsinline: true,
            'aria-label': label,
          })
        : h('button', { type: 'button', class: 'okeru-shot-play', onClick: play }, [
            h('img', { class: 'okeru-shot-light', src: light, alt, width: 1280, height: 800 }),
            h('img', { class: 'okeru-shot-dark', src: dark, alt, width: 1280, height: 800 }),
            h('span', { class: 'okeru-shot-label' }, label),
          ]),
    ]);
  };
});
