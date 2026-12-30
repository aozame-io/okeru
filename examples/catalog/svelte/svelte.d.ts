/** `bun check` は .svelte の中を見られないので、形だけを教える */
declare module '*.svelte' {
  import type { Component } from 'svelte';

  const component: Component;
  export default component;
}
