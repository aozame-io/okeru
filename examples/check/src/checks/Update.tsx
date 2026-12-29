import { Button } from '@najimu/ui/hono';
import { useEffect } from 'hono/jsx/dom';

import { CheckCard } from '../CheckCard';
import { pwa, usePwa } from '../pwa';
import { passed } from '../results';

const KEY = 'okeru-check:built';

export function Update() {
  const { ready } = usePwa();
  useEffect(() => {
    const before = localStorage.getItem(KEY);
    if (before !== null && before !== __BUILT__) passed('update');
    localStorage.setItem(KEY, __BUILT__);
  }, []);
  return (
    <CheckCard
      check="update"
      steps={['アプリを開いたままにする', '新しい版が公開されるのを待つ（1 分ごとに探すよ）']}
      success="「新しい版にする」が出て、押すと下の時刻が変わる"
    >
      <p>今の版: {new Date(__BUILT__).toLocaleString('ja-JP')}</p>
      {ready && (
        <Button emphasis="strong" onClick={pwa.update}>
          新しい版にする
        </Button>
      )}
    </CheckCard>
  );
}
