import type { Meta } from '@soroe/soroe';

import '../../todo/src/style.css';
import { PwaNotices } from '../../todo/src/PwaNotices';
import { notices } from '../shared/notices';
import { framed } from './framed';

export default {
  id: 'todo-notices',
  title: 'やること/お知らせ',
  component: PwaNotices,
  decorators: [framed({ light: '#b0421a', dark: '#ffab8a' })],
  parameters: { layout: 'padded' },
} satisfies Meta<typeof PwaNotices>;

export const Ready = { name: '新しい版がある', ...notices.ready };
export const Offline = { name: 'オフライン', ...notices.offline };
export const Prompt = { name: 'ボタンで入れられる', ...notices.prompt };
export const Ios = { name: 'iPhone と iPad の入れ方', ...notices.ios };
export const Mac = { name: 'Mac の入れ方', ...notices.mac };
export const Inside = { name: 'ほかのアプリの中で開いた', ...notices.inside };
export const All = { name: '全部いっぺんに出た', ...notices.all };
export const Refused = { name: '入れるのを断った', ...notices.refused };
