import { PlusIcon } from '@soroe/icons/preact';
import {
  AppLayout,
  Button,
  Calendar,
  Card,
  Drawer,
  Empty,
  FormField,
  List,
  Stack,
  TextField,
  TimeField,
  todayIn,
} from '@soroe/ui/preact';
import { useEffect, useState } from 'preact/hooks';

import { load, save, type Plan } from './plans';
import { PwaNotices } from './PwaNotices';

const NEW = 'new-plan';
const dialog = (): HTMLDialogElement | null => document.querySelector(`dialog#${NEW}`);
const nameOf = (day: string): string =>
  new Date(`${day}T00:00`).toLocaleDateString('ja-JP', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });

export function App() {
  const [plans, setPlans] = useState(load);
  const [day, setDay] = useState(() => todayIn(undefined));
  const [title, setTitle] = useState('');
  const [time, setTime] = useState<string | undefined>('10:00');

  useEffect(() => save(plans), [plans]);
  useEffect(() => {
    // アイコンの長押しの「予定を足す」（manifest の shortcuts）で開いたとき
    if (!new URLSearchParams(location.search).has('new')) return;
    history.replaceState(null, '', './');
    dialog()?.showModal();
  }, []);

  const shown = plans
    .filter((plan) => plan.day === day)
    .toSorted((a, b) => a.time.localeCompare(b.time));
  const add = (event: Event): void => {
    event.preventDefault();
    if (title.trim() === '' || time === undefined) return;
    const plan: Plan = { id: crypto.randomUUID(), day, time, title: title.trim() };
    setPlans([...plans, plan]);
    setTitle('');
    dialog()?.close();
  };

  return (
    <AppLayout
      title="予定表"
      width="m"
      actions={
        <Button tone="primary" opens={NEW}>
          <PlusIcon /> 足す
        </Button>
      }
    >
      <Stack>
        <PwaNotices />
        <Card>
          <Calendar
            value={day}
            onChange={setDay}
            noteOf={(one) => {
              const count = plans.filter((plan) => plan.day === one).length;
              return count === 0 ? undefined : `予定 ${count} 件`;
            }}
          />
        </Card>
        <Card title={nameOf(day)} level={2}>
          <List label={`${nameOf(day)}の予定`} items={shown} empty={<Empty title="予定は無いよ" />}>
            {(plan) => (
              <div class="row">
                <span>
                  {plan.time} {plan.title}
                </span>
                <Button
                  quiet
                  aria-label={`「${plan.title}」を消す`}
                  onClick={() => setPlans(plans.filter(({ id }) => id !== plan.id))}
                >
                  消す
                </Button>
              </div>
            )}
          </List>
        </Card>
      </Stack>
      <Drawer id={NEW} side="bottom" title={`${nameOf(day)}に足す`}>
        <form onSubmit={add}>
          <Stack>
            <FormField label="何をする？">
              {(control) => (
                <TextField
                  {...control}
                  autofocus
                  value={title}
                  onInput={({ currentTarget }) => setTitle(currentTarget.value)}
                />
              )}
            </FormField>
            <FormField label="時刻">
              {(control) => <TimeField {...control} native value={time} onChange={setTime} />}
            </FormField>
            <Button type="submit" tone="primary">
              足す
            </Button>
          </Stack>
        </form>
      </Drawer>
    </AppLayout>
  );
}
