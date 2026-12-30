import type { Meta, StoryObj } from '@soroe/soroe';
import { expect } from '@soroe/soroe/test';

import '../../memo/src/style.css';
import App from '../../memo/src/App.svelte';
import { save } from '../../memo/src/notes';
import { showPwa, update } from '../shared/pwa';

const meta = {
  id: 'memo-app',
  title: 'メモ/画面全体',
  component: App,
  parameters: { layout: 'padded' },
  beforeEach: () =>
    save([
      { id: '1', text: '牛乳とパンを買う', at: Date.UTC(2026, 11, 24, 3) },
      {
        id: '2',
        text: '電車の中で思いついたこと。\n続きは家で書く。',
        at: Date.UTC(2026, 11, 23, 9),
      },
    ]),
} satisfies Meta;
export default meta;
type Story = StoryObj;

export const Default: Story = { name: 'メモがある' };
export const Empty: Story = { name: 'まだ何も無い', beforeEach: () => save([]) };
export const Offline: Story = { name: 'オフライン', beforeEach: () => showPwa({ online: false }) };
export const Ready: Story = {
  name: '新しい版がある',
  beforeEach: () => showPwa({ ready: true }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: '更新する' }));
    await expect(update).toHaveBeenCalledOnce();
  },
};
export const Add: Story = {
  name: '残す',
  beforeEach: () => save([]),
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('新しいメモ'), '書いてみた');
    await userEvent.click(canvas.getByRole('button', { name: '残す' }));
    await expect(await canvas.findByText('書いてみた')).toBeVisible();
  },
};
