import type { Meta, StoryObj } from '@soroe/soroe';

import '../../budget/src/style.css';
import { App } from '../../budget/src/App';
import { save } from '../../budget/src/data';
import { showPwa } from '../shared/pwa';
import { some } from './budgetData';
import { framed } from './framed';

const meta = {
  id: 'budget-app',
  title: '家計簿/画面全体',
  component: App,
  decorators: [framed({ light: '#0f6b4f', dark: '#6fd6b3' })],
} satisfies Meta<typeof App>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: 'ふだん', beforeEach: () => save(some) };
export const Ready: Story = {
  name: '新しい版がある',
  beforeEach: () => {
    save(some);
    showPwa({ ready: true });
  },
};
