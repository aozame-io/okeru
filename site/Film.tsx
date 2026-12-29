/** @jsxImportSource preact */
/**
 * パッケージのトップページの、紹介の動画（docs/images/demo/ と、訳の同じ名前）。撮り直しは、@okeru/pwa の about.mp4 が
 * `mise run site:film`、@okeru/webview の webview.mp4 が `mise run site:film:webview`。
 * 押すまでは絵だけを出し、動画は読み込まない。
 */
import type { BlockProps } from '@najimu/docs';
import { useEffect, useRef, useState } from 'preact/hooks';

import { ENGLISH, JAPANESE } from './locales';

/** 押す前の絵の大きさ。動画も同じ形にして、押したときに下の文が動かないようにする */
const SHOTS = {
  pwa: { film: 'about', width: 1280, height: 800 },
  webview: { film: 'webview', width: 1280, height: 824 },
} as const;

async function start(video: HTMLVideoElement | null): Promise<void> {
  try {
    await video?.play();
  } catch {
    // 始まらないブラウザでも、再生のボタンは残る
  }
}

export default function Film({ base, path, language }: BlockProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!isPlaying) return;
    // 押したボタンが無くなるので、キーボードの位置を動画に移す
    video.current?.focus();
    void start(video.current);
  }, [isPlaying]);
  const isJapanese = language === 'ja';
  const guide = path.endsWith('webview/') ? 'webview' : 'pwa';
  const { alt, watch } = (isJapanese ? JAPANESE : ENGLISH).picture[guide];
  const { film, width, height } = SHOTS[guide];
  const images = `${base}images/`;
  if (isPlaying)
    return (
      // oxlint-disable-next-line jsx-a11y/media-has-caption -- 声は無く、言葉は画面に出る
      <video
        ref={video}
        src={`${images}${isJapanese ? 'ja/' : ''}demo/${film}.mp4`}
        controls
        playsInline
        width={1280}
        height={720}
        style={{ aspectRatio: `${width} / ${height}` }}
        aria-label={watch}
      />
    );
  return (
    <button type="button" class="okeru-shot-play" onClick={() => setIsPlaying(true)}>
      {guide === 'webview' ? (
        <img src={`${images}window.png`} alt={alt} width={width} height={height} />
      ) : (
        <>
          <img
            class="okeru-shot-light"
            src={`${images}samples-light.png`}
            alt={alt}
            width={width}
            height={height}
          />
          <img
            class="okeru-shot-dark"
            src={`${images}samples-dark.png`}
            alt={alt}
            width={width}
            height={height}
          />
        </>
      )}
      <span class="okeru-shot-label">{watch}</span>
    </button>
  );
}
