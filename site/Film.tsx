/** @jsxImportSource preact */
/**
 * @okeru/pwa のトップページの、紹介の動画（docs/images/demo/about.mp4 と、訳の同じ名前）。撮り直しは `mise run site:film`。
 * 押すまでは絵だけを出し、動画は読み込まない。
 */
import type { BlockProps } from '@najimu/docs';
import { useEffect, useRef, useState } from 'preact/hooks';

import { ENGLISH, JAPANESE } from './locales';

async function start(video: HTMLVideoElement | null): Promise<void> {
  try {
    await video?.play();
  } catch {
    // 始まらないブラウザでも、再生のボタンは残る
  }
}

export default function Film({ base, language }: BlockProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!isPlaying) return;
    // 押したボタンが無くなるので、キーボードの位置を動画に移す
    video.current?.focus();
    void start(video.current);
  }, [isPlaying]);
  const isJapanese = language === 'ja';
  const { alt, watch } = (isJapanese ? JAPANESE : ENGLISH).picture.pwa;
  const images = `${base}images/`;
  if (isPlaying)
    return (
      // oxlint-disable-next-line jsx-a11y/media-has-caption -- 声は無く、言葉は画面に出る
      <video
        ref={video}
        src={`${images}${isJapanese ? 'ja/' : ''}demo/about.mp4`}
        controls
        playsInline
        width={1280}
        height={720}
        aria-label={watch}
      />
    );
  return (
    <button type="button" class="okeru-shot-play" onClick={() => setIsPlaying(true)}>
      <img
        class="okeru-shot-light"
        src={`${images}samples-light.png`}
        alt={alt}
        width={1280}
        height={800}
      />
      <img
        class="okeru-shot-dark"
        src={`${images}samples-dark.png`}
        alt={alt}
        width={1280}
        height={800}
      />
      <span class="okeru-shot-label">{watch}</span>
    </button>
  );
}
