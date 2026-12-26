import { Button } from '@najimu/ui/hono';
import { keepAwake } from '@okeru/okeru';
import { useEffect, useState } from 'hono/jsx/dom';

import { CheckCard } from '../CheckCard';
import { passed } from '../results';

const GOAL = 90;

export function Awake() {
  const [on, setOn] = useState(false);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    setSeconds(0);
    const stop = keepAwake();
    let shown = 0;
    const timer = setInterval(() => {
      // 画面が消えたら、見えていた時間は数え直し
      shown = document.visibilityState === 'visible' ? shown + 1 : 0;
      setSeconds(shown);
      if (shown === GOAL) passed('awake');
    }, 1000);
    return () => {
      stop();
      clearInterval(timer);
    };
  }, [on]);
  return (
    <CheckCard
      check="awake"
      unable={'wakeLock' in navigator ? undefined : 'このブラウザは対応していないよ。'}
      steps={[
        '端末の設定で、画面が消えるまでの時間を 30 秒か 1 分にする',
        '「つけたままにする」を押して、さわらずに待つ',
      ]}
      success={`${GOAL}秒たっても画面が消えない`}
    >
      <Button tone={on ? 'neutral' : 'primary'} onClick={() => setOn(!on)}>
        {on ? `やめる（${seconds}秒）` : 'つけたままにする'}
      </Button>
    </CheckCard>
  );
}
