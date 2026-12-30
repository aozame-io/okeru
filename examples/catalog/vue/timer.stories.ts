import type { Meta, StoryObj } from '@soroe/soroe';
import { expect, waitFor } from '@soroe/soroe/test';

import '../../timer/src/style.css';
import App from '../../timer/src/App.vue';
import { install, keepAwake, showPwa, stopAwake } from '../shared/pwa';

const meta = {
  id: 'timer-app',
  title: 'タイマー/画面全体',
  component: App,
  parameters: { layout: 'padded' },
} satisfies Meta;
export default meta;
type Story = StoryObj;

export const Default: Story = { name: 'ふだん' };
/** 動いているあいだだけ、画面をつけたままにする */
export const Running: Story = {
  name: '動かして、止める',
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: '始める' }));
    await waitFor(() => expect(keepAwake).toHaveBeenCalledOnce());
    await userEvent.click(canvas.getByRole('button', { name: '止める' }));
    await waitFor(() => expect(stopAwake).toHaveBeenCalledOnce());
  },
};
export const Prompt: Story = {
  name: 'ボタンで入れられる',
  beforeEach: () => showPwa({ way: 'prompt' }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'アプリとして入れる' }));
    await expect(install).toHaveBeenCalledOnce();
  },
};
export const Ios: Story = {
  name: 'iPhone と iPad の入れ方',
  beforeEach: () => showPwa({ way: 'ios' }),
};
export const Mac: Story = { name: 'Mac の入れ方', beforeEach: () => showPwa({ way: 'mac' }) };
export const Inside: Story = {
  name: 'ほかのアプリの中で開いた',
  beforeEach: () => showPwa({ way: 'browser' }),
};
