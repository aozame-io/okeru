import { Button, Stack } from '@najimu/ui/hono';
import { useEffect, useState } from 'hono/jsx/dom';

import { CheckCard } from '../CheckCard';
import { usePwa } from '../pwa';
import { passed } from '../results';

/** LINE や Instagram の中のブラウザで開かれたとき。そこではインストールできないので、先に外へ案内する */
export function Inside() {
  const { way } = usePwa();
  const inside = way === 'browser';
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (inside) passed('inside');
  }, [inside]);
  const copy = (
    <Button
      onClick={async () => {
        await navigator.clipboard.writeText(location.href);
        setCopied(true);
      }}
    >
      {copied ? 'コピーしたよ' : 'このアプリのリンクをコピー'}
    </Button>
  );
  if (!inside) {
    return (
      <CheckCard
        check="inside"
        steps={['リンクをコピーして、LINE で自分に送る', 'LINE の中でリンクを押して開く']}
        success="「ほかのアプリの中で開いてるよ」と案内が出る"
      >
        {copy}
      </CheckCard>
    );
  }
  return (
    <CheckCard
      check="inside"
      steps={[
        'メニュー（「…」や共有のボタン）から「ブラウザで開く」を選ぶ',
        '見つからなければ、リンクをコピーして Safari か Chrome に貼る',
      ]}
      success="ほかのアプリの中で開いてるよ、と気づけた。インストールは外のブラウザでね"
    >
      <Stack row>{copy}</Stack>
    </CheckCard>
  );
}
