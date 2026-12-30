/** `bun check` は .vue の中を見られないので、形だけを教える */
declare module '*.vue' {
  import type { DefineComponent } from 'vue';

  const component: DefineComponent;
  export default component;
}
