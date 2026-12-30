import { createRoot } from 'react-dom/client';
import { mount } from 'svelte';
import { createApp } from 'vue';

import { App as ReactApp } from './App';
import Svelte from './App.svelte';
import Vue from './App.vue';

createRoot(document.querySelector('#react')!).render(<ReactApp />);
createApp(Vue).mount('#vue');
mount(Svelte, { target: document.querySelector('#svelte')! });
