/** お知らせ（PwaNotices）の見本。家計簿・やること・予定表は、同じ画面を別の道具で描いているので、中身は 1 つ */
import type { StoryObj } from '@soroe/soroe';
import { expect } from '@soroe/soroe/test';

import { install, showPwa, update } from './pwa';

type Story = StoryObj<object>;

const openSteps: Story['play'] = async ({ canvas, userEvent }) => {
  await userEvent.click(canvas.getByRole('button', { name: '入れ方を見る' }));
  await expect(canvas.getByRole('dialog', { name: 'アプリとして入れる' })).toBeVisible();
};

export const notices = {
  ready: {
    beforeEach: () => showPwa({ ready: true }),
    play: async ({ canvas, userEvent }) => {
      await userEvent.click(canvas.getByRole('button', { name: '更新する' }));
      await expect(update).toHaveBeenCalledOnce();
    },
  },
  offline: { beforeEach: () => showPwa({ online: false }) },
  // Chrome など。押すと、ブラウザが入れるか聞く
  prompt: {
    beforeEach: () => showPwa({ way: 'prompt' }),
    play: async ({ canvas, userEvent }) => {
      await userEvent.click(canvas.getByRole('button', { name: '入れる' }));
      await expect(install).toHaveBeenCalledOnce();
    },
  },
  ios: {
    beforeEach: () => showPwa({ way: 'ios' }),
    play: openSteps,
  },
  mac: { beforeEach: () => showPwa({ way: 'mac' }), play: openSteps },
  // LINE などの中のブラウザ。先に Safari か Chrome で開き直してもらう
  inside: {
    beforeEach: () => showPwa({ way: 'browser' }),
    play: openSteps,
  },
  all: {
    beforeEach: () => showPwa({ ready: true, online: false, way: 'prompt' }),
  },
  refused: {
    beforeEach: () => showPwa({ way: 'prompt' }),
    play: async ({ canvas, userEvent }) => {
      await userEvent.click(canvas.getByRole('button', { name: /閉じる/u }));
      await expect(canvas.queryByText('アプリになるよ')).not.toBeInTheDocument();
    },
  },
} satisfies Record<string, Story>;
