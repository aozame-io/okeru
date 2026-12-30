import { defineConfig } from '@soroe/soroe';

import { shared } from '../shared/config';

export default defineConfig({ ...shared, title: 'okeru（Preact）', renderer: 'preact' });
