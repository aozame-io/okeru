import type { Meta, StoryObj } from '@soroe/soroe';
import { expect, fn } from '@soroe/soroe/test';

import '../../budget/src/style.css';
import { Settings } from '../../budget/src/Settings';
import { some } from './budgetData';
import { framed } from './framed';

const meta = {
  id: 'budget-settings',
  title: '家計簿/設定',
  component: Settings,
  decorators: [framed({ light: '#0f6b4f', dark: '#6fd6b3' })],
  parameters: { layout: 'padded' },
  args: { data: some, onChange: fn() },
} satisfies Meta<typeof Settings>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: 'ふだん' };
export const Clear: Story = {
  name: '全部消す前に聞く',
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: '消す' }));
    await expect(canvas.getByText('付けたものを全部消す？')).toBeVisible();
    await expect(args.onChange).not.toHaveBeenCalled();
  },
};
