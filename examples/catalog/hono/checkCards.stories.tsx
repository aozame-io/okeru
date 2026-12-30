import type { Meta, StoryObj } from '@soroe/soroe';
import { expect } from '@soroe/soroe/test';

import '../../check/src/style.css';
import { CheckCard } from '../../check/src/CheckCard';
import { clearResults, passed } from '../../check/src/results';
import { framed } from './framed';

const meta = {
  id: 'check-card',
  title: '実機チェック/確認のカード',
  component: CheckCard,
  decorators: [framed({ light: '#0b7a75', dark: '#5fd3cb' })],
  parameters: { layout: 'padded' },
  args: {
    check: 'offline',
    steps: ['機内モードにする', 'アプリを完全に閉じる', 'もう一度開く'],
    success: 'つながらないのに、この画面が出る',
  },
  // 結果は、読み込んだときの物を覚えている。localStorage を空にするだけでは消えない
  beforeEach: clearResults,
} satisfies Meta<typeof CheckCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Todo: Story = { name: 'まだ' };
export const Done: Story = {
  name: 'できた',
  beforeEach: () => passed('offline'),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('できた')).toBeVisible();
  },
};
export const Unable: Story = {
  name: 'この端末ではできない',
  args: { unable: 'このブラウザは対応していないよ。' },
};
