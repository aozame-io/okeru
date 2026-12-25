<script setup>
import { startPwa } from '@okeru/okeru';
import { ref, shallowRef, onScopeDispose } from 'vue';
const pwa = startPwa();
const s = shallowRef(pwa.get());
onScopeDispose(
  pwa.subscribe((v) => {
    s.value = v;
  }),
);
const t = ref('');
const late = async () => {
  t.value = (await import('./late')).text;
};
</script>
<template>
  <h1>vue</h1>
  <p id="s">{{ JSON.stringify(s) }}</p>
  <button @click="late">late</button><i>{{ t }}</i>
</template>
