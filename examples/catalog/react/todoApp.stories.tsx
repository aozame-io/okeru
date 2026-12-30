import type { Meta, StoryObj } from '@soroe/soroe';
import { expect } from '@soroe/soroe/test';

import '../../todo/src/style.css';
import { App } from '../../todo/src/App';
import type { Task } from '../../todo/src/useTasks';
import { framed } from './framed';

const has = (tasks: Task[]) => (): void =>
  localStorage.setItem('okeru-todo:tasks', JSON.stringify(tasks));
const TASKS: Task[] = [
  { id: '1', title: '牛乳を買う', done: false },
  { id: '2', title: '写真を整理する', done: false },
  { id: '3', title: '本を返す', done: true },
];

const meta = {
  id: 'todo-app',
  title: 'やること/画面全体',
  component: App,
  decorators: [framed({ light: '#b0421a', dark: '#ffab8a' })],
  beforeEach: has(TASKS),
} satisfies Meta<typeof App>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: 'やることがある' };
export const Empty: Story = { name: '全部すんだ', beforeEach: has([]) };
export const Add: Story = {
  name: '足す',
  beforeEach: has([]),
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('新しいやること'), '花に水をやる');
    await userEvent.click(canvas.getByRole('button', { name: '足す' }));
    await expect(await canvas.findByRole('checkbox', { name: '花に水をやる' })).toBeVisible();
  },
};
export const Undo: Story = {
  name: '消して、元に戻せる',
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: '「牛乳を買う」を消す' }));
    await expect(canvas.queryByRole('checkbox', { name: '牛乳を買う' })).not.toBeInTheDocument();
    await expect(await canvas.findByRole('button', { name: '元に戻す' })).toBeVisible();
  },
};
