import {
  Button,
  Card,
  ConfirmDialog,
  NumberField,
  saveFile,
  SegmentedControl,
  SettingRow,
  useToast,
  useUi,
} from '@najimu/ui/hono';

import { asCsv, type Data } from './data';

type Props = { data: Data; onChange: (data: Data) => void };

export function Settings({ data, onChange }: Props) {
  const { theme, setTheme } = useUi();
  const toast = useToast();
  return (
    <Card title="設定" level={2}>
      <SettingRow title="1 か月の予算" description="円で入れてね" below>
        {(control) => (
          <NumberField
            {...control}
            min={0}
            step={1000}
            value={data.budget}
            onInput={(event: Event) => {
              const budget = Number((event.target as HTMLInputElement).value);
              if (budget >= 0) onChange({ ...data, budget });
            }}
          />
        )}
      </SettingRow>
      <SettingRow title="見た目" below>
        <SegmentedControl
          label="見た目"
          items={[
            { id: 'system', title: '端末に合わせる' },
            { id: 'light', title: '明るい' },
            { id: 'dark', title: '暗い' },
          ]}
          selected={theme}
          onSelect={setTheme}
        />
      </SettingRow>
      <SettingRow title="書き出す" description="表計算で開ける CSV のファイルにするよ">
        <Button
          onClick={() => {
            // 先頭の印は、Excel が文字を正しく読むため
            saveFile(new Blob(['\uFEFF', asCsv(data)], { type: 'text/csv' }), 'kakeibo.csv');
          }}
        >
          CSV にする
        </Button>
      </SettingRow>
      <SettingRow title="全部消す" description="予算はそのまま、付けたものだけ消えるよ">
        <Button tone="danger" opens="clear">
          消す
        </Button>
      </SettingRow>
      <ConfirmDialog
        id="clear"
        title="付けたものを全部消す？"
        description="元には戻せないよ。"
        confirmLabel="全部消す"
        tone="danger"
        onConfirm={() => {
          onChange({ ...data, entries: [] });
          toast('全部消したよ');
        }}
      />
    </Card>
  );
}
