import { startPwa, type PwaState } from '@okeru/okeru';
/** okeru を始める。アプリの中で 1 回だけ */
import { useSyncExternalStore } from 'hono/jsx/dom';

// 新しい版を 1 分ごとに探す。確かめやすいように短くしてある。ふつうのアプリは書かなくていい（1 時間ごと）
export const pwa = startPwa({ every: 1 });

export const usePwa = (): PwaState => useSyncExternalStore(pwa.subscribe, pwa.get, pwa.get);
