<script setup lang="ts">
import { createTask } from '@okeru/pwa';
import { onScopeDispose, ref, shallowRef, watchEffect } from 'vue';

import { lengthOf } from './rust';

const word = ref('a');
const task = createTask((signal, text: string) => lengthOf(text, { signal }));
const state = shallowRef(task.get());
onScopeDispose(
  task.subscribe((now) => {
    state.value = now;
  }),
);
watchEffect((onCleanup) => {
  task.run(word.value);
  onCleanup(task.stop);
});
</script>
<template>
  <input v-model="word" aria-label="vue" />
  <p class="task">{{ state.isRunning ? '…' : (state.error?.message ?? state.value) }}</p>
</template>
