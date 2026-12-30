import { todayIn } from '@najimu/ui/preact';
import type { Meta, StoryObj } from '@soroe/soroe';
import { expect } from '@soroe/soroe/test';

import '../../calendar/src/style.css';
import { App } from '../../calendar/src/App';
import { save } from '../../calendar/src/plans';
import { framed } from './framed';

const day = todayIn(undefined);

const meta = {
  id: 'calendar-app',
  title: '予定表/画面全体',
  component: App,
  decorators: [framed({ light: '#1f5fa8', dark: '#8fc1ff' })],
} satisfies Meta<typeof App>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: '予定がある',
  beforeEach: () =>
    save([
      { id: '1', day, time: '10:00', title: '歯医者' },
      { id: '2', day, time: '18:30', title: '夕ごはんの買いもの' },
    ]),
};
export const Empty: Story = { name: '予定が無い' };
export const Add: Story = {
  name: '足す',
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getAllByRole('button', { name: '足す' })[0]!);
    await userEvent.type(await canvas.findByLabelText('何をする？'), '散歩');
    await userEvent.click(canvas.getAllByRole('button', { name: '足す' }).at(-1)!);
    await expect(await canvas.findByText('10:00 散歩')).toBeVisible();
  },
};
