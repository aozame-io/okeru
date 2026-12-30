import type { Meta, StoryObj } from '@soroe/soroe';
import { expect, waitFor } from '@soroe/soroe/test';

import '../../check/src/style.css';
import { App } from '../../check/src/App';
import { Awake } from '../../check/src/checks/Awake';
import { Inside } from '../../check/src/checks/Inside';
import { Share } from '../../check/src/checks/Share';
import { Update } from '../../check/src/checks/Update';
import { clearResults } from '../../check/src/results';
import { keepAwake, share, showPwa, stopAwake, update } from '../shared/pwa';
import { framed } from './framed';

const meta = {
  id: 'check-app',
  title: '実機チェック/そのほか',
  component: App,
  decorators: [framed({ light: '#0b7a75', dark: '#5fd3cb' })],
  parameters: { layout: 'padded' },
  beforeEach: clearResults,
} satisfies Meta<typeof App>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Whole: Story = { name: '画面全体', parameters: { layout: 'fullscreen' } };
export const NewBuild: Story = {
  name: '新しい版がある',
  render: () => <Update />,
  beforeEach: () => showPwa({ ready: true }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: '新しい版にする' }));
    await expect(update).toHaveBeenCalledOnce();
  },
};
export const Shared: Story = {
  name: '共有を受け取った',
  render: () => <Share />,
  play: async ({ canvas }) => {
    await share({
      title: '旅行の写真',
      text: '海がきれい',
      url: '',
      files: [],
      how: 'shared',
      handles: [],
    });
    await expect(await canvas.findByText('旅行の写真')).toBeVisible();
  },
};
export const KeepOn: Story = {
  name: '画面をつけたままにする',
  render: () => <Awake />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'つけたままにする' }));
    await waitFor(() => expect(keepAwake).toHaveBeenCalledOnce());
    await userEvent.click(canvas.getByRole('button', { name: /やめる/u }));
    await waitFor(() => expect(stopAwake).toHaveBeenCalledOnce());
  },
};
export const InLine: Story = {
  name: 'LINE などの中で開いた',
  render: () => <Inside />,
  beforeEach: () => showPwa({ way: 'browser' }),
};
