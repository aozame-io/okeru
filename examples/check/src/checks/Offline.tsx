import { useEffect } from 'hono/jsx/dom';

import { CheckCard } from '../CheckCard';
import { passed } from '../results';

/** 開いたときに、もうつながっていなかったか */
const openedOffline = !navigator.onLine;

export function Offline() {
  useEffect(() => {
    if (openedOffline) passed('offline');
  }, []);
  return (
    <CheckCard
      check="offline"
      steps={[
        '機内モードにする（Wi-Fi も切れているか見てね）',
        'アプリの一覧から上に払って、このアプリを完全に閉じる',
        'もう一度開く',
      ]}
      success="つながらないのに、この画面が出る"
    />
  );
}
