import { defineConfig } from '@soroe/soroe';

import { shared } from '../shared/config';

export default defineConfig({ ...shared, title: 'okeru（Svelte）', renderer: 'svelte' });
