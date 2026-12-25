import { startPwa, type PwaState } from '@okeru/okeru';
import { onScopeDispose, shallowRef, type ShallowRef } from 'vue';

export const pwa = startPwa();

/** okeru の状態を Vue の ref にする。これだけで足りるので、okeru に Vue 用の部品は無い */
export function usePwa(): ShallowRef<PwaState> {
  const state = shallowRef(pwa.get());
  onScopeDispose(
    pwa.subscribe((now) => {
      state.value = now;
    }),
  );
  return state;
}
