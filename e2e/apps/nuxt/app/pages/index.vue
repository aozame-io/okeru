<script setup>
import { startPwa } from '@okeru/okeru';
const s = shallowRef(startPwa().get());
onMounted(() =>
  onScopeDispose(
    startPwa().subscribe((v) => {
      s.value = v;
    }),
  ),
);
const t = ref('');
const late = async () => {
  t.value = (await import('../late')).text;
};
</script>
<template>
  <main>
    <h1>nuxt</h1>
    <p id="s">{{ JSON.stringify(s) }}</p>
    <button @click="late">late</button><i>{{ t }}</i
    ><NuxtLink to="/about">about</NuxtLink>
  </main>
</template>
