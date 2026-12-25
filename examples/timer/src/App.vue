<script setup lang="ts">
import { keepAwake } from '@okeru/okeru';
import { computed, onScopeDispose, ref, watch } from 'vue';

import { pwa, usePwa } from './usePwa';

const state = usePwa();

const minutes = ref(3);
/** 終わる時刻。動いていないあいだは undefined */
const end = ref<number>();
const now = ref(Date.now());
const finished = ref(false);

const left = computed(() =>
  end.value === undefined
    ? minutes.value * 60
    : Math.max(0, Math.ceil((end.value - now.value) / 1000)),
);
const shown = computed(
  () => `${Math.floor(left.value / 60)}:${String(left.value % 60).padStart(2, '0')}`,
);

const timer = setInterval(() => {
  now.value = Date.now();
}, 200);
onScopeDispose(() => clearInterval(timer));

// 動いているあいだだけ、画面をつけたままにする。止まったら、いつもどおり消える
watch(end, (value, _before, onCleanup) => {
  if (value !== undefined) onCleanup(keepAwake());
});

function start(): void {
  finished.value = false;
  now.value = Date.now();
  end.value = now.value + minutes.value * 60_000;
}
const stop = (): void => {
  end.value = undefined;
};
watch(left, (seconds) => {
  if (seconds > 0 || end.value === undefined) return;
  stop();
  finished.value = true;
  // iPhone の Safari には無い
  if ('vibrate' in navigator) navigator.vibrate([300, 100, 300]);
});
</script>

<template>
  <h1>タイマー</h1>
  <p class="time" role="timer">{{ shown }}</p>
  <p v-if="finished" role="status" class="center">できあがり！</p>
  <div v-if="end === undefined" class="row">
    <button
      v-for="choice in [1, 3, 5, 10]"
      :key="choice"
      :aria-pressed="minutes === choice"
      @click="minutes = choice"
    >
      {{ choice }}分
    </button>
  </div>
  <div class="row">
    <button v-if="end === undefined" class="main" @click="start">始める</button>
    <button v-else class="main" @click="stop">止める</button>
  </div>

  <!-- 入れ方はブラウザで違うので、okeru が教えてくれる way で出し分ける -->
  <aside v-if="!state.installed">
    <button v-if="state.way === 'prompt'" @click="pwa.install()">アプリとして入れる</button>
    <p v-else-if="state.way === 'ios'">
      共有ボタンから「ホーム画面に追加」を選ぶと、アプリとして入るよ。
    </p>
    <p v-else-if="state.way === 'mac'">
      「ファイル」のメニューの「Dock に追加」で、アプリとして入るよ。
    </p>
    <p v-else-if="state.way === 'browser'">
      アプリとして入れるには、Safari か Chrome で開き直してね。
    </p>
  </aside>
</template>
