import type { Meta } from '@soroe/soroe';

import '../../calendar/src/style.css';
import { PwaNotices } from '../../calendar/src/PwaNotices';
import { notices } from '../shared/notices';
import { framed } from './framed';

export default {
  id: 'calendar-notices',
  title: '予定表/お知らせ',
  component: PwaNotices,
  decorators: [framed({ light: '#1f5fa8', dark: '#8fc1ff' })],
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
