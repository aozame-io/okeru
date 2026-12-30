import { Stack } from '@najimu/ui/hono';
import type { Meta, StoryObj } from '@soroe/soroe';
import { expect, fn } from '@soroe/soroe/test';

import '../../budget/src/style.css';
import { Month } from '../../budget/src/Month';
import { little, none, over, some } from './budgetData';
import { framed } from './framed';

const meta = {
  id: 'budget-month',
  title: '家計簿/今月',
  component: Month,
  decorators: [framed({ light: '#0f6b4f', dark: '#6fd6b3' })],
  parameters: { layout: 'padded' },
  // アプリと同じように、カードの間を空ける
  render: (args) => (
    <Stack>
      <Month {...args} />
    </Stack>
  ),
  args: { data: some, onChange: fn() },
} satisfies Meta<typeof Month>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Some: Story = { name: '使ったお金がある' };
export const None: Story = { name: 'まだ何も無い', args: { data: none } };
export const Little: Story = { name: '残りが少ない', args: { data: little } };
export const Over: Story = { name: '予算を超えた', args: { data: over } };
export const Add: Story = {
  name: '付ける',
  args: { data: none },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('金額（円）'), '800');
    await userEvent.click(canvas.getByRole('button', { name: '付ける' }));
    await expect(args.onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        entries: [expect.objectContaining({ kind: '食べもの', yen: 800 })],
      }),
    );
  },
};
