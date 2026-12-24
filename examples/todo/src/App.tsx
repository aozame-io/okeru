import { TrashIcon } from '@soroe/icons/react';
import {
  AppLayout,
  Badge,
  Button,
  Choice,
  Empty,
  IconButton,
  SortableList,
  Stack,
  TabPanel,
  Tabs,
  TextField,
  useToast,
} from '@soroe/ui/react';
import { useState } from 'react';

import { PwaNotices } from './PwaNotices';
import { useTasks, type Task } from './useTasks';

export function App() {
  const [tasks, setTasks] = useTasks();
  const [title, setTitle] = useState('');
  const [tab, setTab] = useState<'open' | 'done'>('open');
  const toast = useToast();

  const open = tasks.filter(({ done }) => !done);
  const done = tasks.filter((task) => task.done);
  const shown = tab === 'open' ? open : done;

  const change = (task: Task, isDone: boolean): void =>
    setTasks((now) => now.map((one) => (one.id === task.id ? { ...one, done: isDone } : one)));
  const remove = (task: Task): void => {
    const before = tasks;
    setTasks(tasks.filter(({ id }) => id !== task.id));
    toast(`「${task.title}」を消したよ`, {
      action: { label: '元に戻す', onPress: () => setTasks(before) },
    });
  };

  return (
    <AppLayout title="やること" width="m" actions={<Badge>{`残り ${open.length}`}</Badge>}>
      <Stack>
        <PwaNotices />
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (title.trim() === '') return;
            setTasks([...tasks, { id: crypto.randomUUID(), title: title.trim(), done: false }]);
            setTitle('');
            setTab('open');
          }}
        >
          <Stack gap="s">
            <TextField
              size="l"
              aria-label="新しいやること"
              placeholder="牛乳を買う"
              value={title}
              onChange={({ currentTarget }) => setTitle(currentTarget.value)}
            />
            <Button type="submit" tone="primary" size="l">
              足す
            </Button>
          </Stack>
        </form>
        <Tabs
          label="どれを見るか"
          items={[
            { id: 'open', title: `残り（${open.length}）` },
            { id: 'done', title: `すんだ（${done.length}）` },
          ]}
          selected={tab}
          onSelect={setTab}
        />
        {shown.length === 0 ? (
          <Empty title={tab === 'open' ? '全部すんだよ' : 'まだ無いよ'} />
        ) : (
          <SortableList
            label={tab === 'open' ? '残り' : 'すんだ'}
            items={shown}
            onOrder={(items) =>
              setTasks(tab === 'open' ? [...items, ...done] : [...open, ...items])
            }
          >
            {(task) => (
              <div className="row">
                <Choice
                  type="checkbox"
                  checked={task.done}
                  onChange={(checked) => change(task, checked)}
                >
                  {task.title}
                </Choice>
                <IconButton
                  icon={<TrashIcon />}
                  label={`「${task.title}」を消す`}
                  onClick={() => remove(task)}
                />
              </div>
            )}
          </SortableList>
        )}
      </Stack>
    </AppLayout>
  );
}
