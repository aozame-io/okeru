import {
  Button,
  Card,
  DateField,
  Empty,
  FormField,
  List,
  Meter,
  NumberField,
  Select,
  Stack,
  Stat,
  todayIn,
  useToast,
} from '@soroe/ui/hono';
import { useState } from 'hono/jsx/dom';

import { KINDS, yen, type Data } from './data';

type Props = { data: Data; onChange: (data: Data) => void };

export function Month({ data, onChange }: Props) {
  const toast = useToast();
  const today = todayIn(undefined);
  const [amount, setAmount] = useState('');
  const [kind, setKind] = useState<string>(KINDS[0]);
  const [day, setDay] = useState<string | undefined>(today);

  const month = today.slice(0, 7);
  const entries = data.entries.filter((entry) => entry.day.startsWith(month));
  const spent = entries.reduce((sum, entry) => sum + entry.yen, 0);
  const left = data.budget - spent;

  const add = (event: Event): void => {
    event.preventDefault();
    const value = Number(amount);
    if (!(value > 0) || day === undefined) return;
    const entry = { id: crypto.randomUUID(), day, kind, yen: Math.round(value) };
    onChange({
      ...data,
      entries: [entry, ...data.entries].toSorted((a, b) => b.day.localeCompare(a.day)),
    });
    setAmount('');
    toast(`${kind} ${yen(entry.yen)} を付けたよ`);
  };
  const remove = (id: string): void =>
    onChange({ ...data, entries: data.entries.filter((entry) => entry.id !== id) });

  return (
    <>
      <Card>
        <Stack>
          <Stat label="今月の残り" value={yen(left)} hint={`予算 ${yen(data.budget)}`} />
          <Meter
            label="使ったお金"
            value={Math.min(spent, data.budget)}
            max={Math.max(data.budget, 1)}
            text={`${yen(spent)} 使った`}
            tone={left < 0 ? 'danger' : left < data.budget * 0.2 ? 'warning' : 'neutral'}
          />
        </Stack>
      </Card>
      <Card title="使ったお金を付ける" level={2}>
        <form onSubmit={add}>
          <Stack>
            <FormField label="金額（円）">
              {(control) => (
                <NumberField
                  {...control}
                  min={1}
                  step={1}
                  value={amount}
                  onInput={(event: Event) => setAmount((event.target as HTMLInputElement).value)}
                />
              )}
            </FormField>
            <FormField label="種類">
              {(control) => (
                <Select
                  id={control.id}
                  value={kind}
                  onChange={(event: Event) => setKind((event.target as HTMLSelectElement).value)}
                >
                  {KINDS.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>
            <FormField label="日付">
              {(control) => <DateField {...control} native value={day} onChange={setDay} />}
            </FormField>
            <Button type="submit" tone="primary">
              付ける
            </Button>
          </Stack>
        </form>
      </Card>
      <Card title="今月の一覧" level={2}>
        <List
          label="今月使ったお金"
          items={entries}
          empty={<Empty title="まだ何も無いよ">上から付けてみてね。</Empty>}
        >
          {(entry) => (
            <div class="row">
              <span>
                {entry.day.slice(5).replace('-', '/')} {entry.kind}
              </span>
              <strong>{yen(entry.yen)}</strong>
              <Button
                quiet
                aria-label={`${entry.kind} ${yen(entry.yen)} を消す`}
                onClick={() => remove(entry.id)}
              >
                消す
              </Button>
            </div>
          )}
        </List>
      </Card>
    </>
  );
}
