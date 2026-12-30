import type { Meta, StoryObj } from '@soroe/soroe';
import { expect } from '@soroe/soroe/test';

import '../../check/src/style.css';
import { Install } from '../../check/src/checks/Install';
import { clearResults } from '../../check/src/results';
import { install, showPwa } from '../shared/pwa';
import { framed } from './framed';

const meta = {
  id: 'check-install',
  title: '実機チェック/ホーム画面から開く',
  component: Install,
  decorators: [framed({ light: '#0b7a75', dark: '#5fd3cb' })],
  parameters: { layout: 'padded' },
  beforeEach: clearResults,
} satisfies Meta<typeof Install>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Prompt: Story = {
  name: 'ボタンで入れられる',
  beforeEach: () => showPwa({ way: 'prompt' }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'インストール' }));
    await expect(install).toHaveBeenCalledOnce();
  },
};
export const Ios: Story = { name: 'iPhone と iPad', beforeEach: () => showPwa({ way: 'ios' }) };
export const Mac: Story = { name: 'Mac', beforeEach: () => showPwa({ way: 'mac' }) };
export const Inside: Story = {
  name: 'ほかのアプリの中で開いた',
  beforeEach: () => showPwa({ way: 'browser' }),
};
export const Unknown: Story = { name: '入れ方が分からない' };
export const Installed: Story = {
  name: '入れて開いた',
  beforeEach: () => showPwa({ installed: true }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('できた')).toBeVisible();
  },
};
