import { defineConfig } from '@soroe/soroe';

import { shared } from '../shared/config';

export default defineConfig({
  ...shared,
  title: 'okeru（React）',
  renderer: 'react',
  // 写真は IndexedDB にある。同じサイトにあるアルバムのアプリの写真に、触らないように
  mocks: [...shared.mocks, '../../album/src/pictures.ts'],
});
