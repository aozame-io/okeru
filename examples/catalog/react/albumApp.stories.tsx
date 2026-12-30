import type { Meta, StoryObj } from '@soroe/soroe';
import { expect, mocked } from '@soroe/soroe/test';

import '../../album/src/style.css';
import { App } from '../../album/src/App';
import { add, all, type Picture } from '../../album/src/pictures';
import { framed } from './framed';

/** 1 色の絵。本物の写真の代わり */
const picture = (id: string, name: string, color: string): Picture => ({
  id,
  file: new File(
    [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><path fill="${color}" d="M0 0h4v4H0z"/></svg>`,
    ],
    name,
    { type: 'image/svg+xml' },
  ),
});

const meta = {
  id: 'album-app',
  title: 'アルバム/画面全体',
  component: App,
  decorators: [framed({ light: '#4b3fa7', dark: '#b3a9ff' })],
  beforeEach: () => {
    mocked(all).mockResolvedValue([
      picture('1', '海.svg', '#5aa9c9'),
      picture('2', '山.svg', '#6aa36f'),
      picture('3', '夕焼け.svg', '#e08a5b'),
    ]);
  },
} satisfies Meta<typeof App>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: '写真がある' };
export const Empty: Story = {
  name: 'まだ写真が無い',
  beforeEach: () => {
    mocked(all).mockResolvedValue([]);
  },
};
export const Failed: Story = {
  name: '残せなかった',
  beforeEach: () => {
    mocked(all).mockResolvedValue([]);
    mocked(add).mockRejectedValue(new Error('空きが無い'));
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const input = canvasElement.querySelector<HTMLInputElement>('input[type=file]');
    await userEvent.upload(input!, new File(['x'], '海.png', { type: 'image/png' }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent('残せなかったよ');
  },
};
