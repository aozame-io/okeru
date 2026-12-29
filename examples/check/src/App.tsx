import { AppLayout, Badge, Button, Card, Muted, Stack } from '@najimu/ui/hono';
import { useState } from 'hono/jsx/dom';

import { Awake } from './checks/Awake';
import { Inside } from './checks/Inside';
import { Install } from './checks/Install';
import { Offline } from './checks/Offline';
import { Share } from './checks/Share';
import { Update } from './checks/Update';
import { pwa, usePwa } from './pwa';
import { CHECKS, clearResults, resultsAsText, useResults } from './results';

export function App() {
  const { online } = usePwa();
  const done = Object.keys(useResults()).length;
  const [copied, setCopied] = useState(false);
  return (
    <AppLayout
      title="okeru 実機チェック"
      width="m"
      actions={online ? <Badge>オンライン</Badge> : <Badge tone="warning">オフライン</Badge>}
    >
      <Stack>
        <p>
          上から順に試してね。うまくいくと自動で「できた」に変わるよ（{done} /{' '}
          {Object.keys(CHECKS).length}）。
        </p>
        <Inside />
        <Install />
        <Offline />
        <Share />
        <Awake />
        <Update />
        <Card title="ここでは試せないもの" level={2}>
          <p>
            プッシュ通知（startPush）と、つながらないときに送ったものの送り直し（resend）は、受け取るサーバーが要るよ。
            ここはファイルを置いてあるだけの場所だから、どちらも入れてないよ。
          </p>
        </Card>
        <Stack row>
          <Button
            emphasis="strong"
            onClick={async () => {
              await navigator.clipboard.writeText(resultsAsText());
              setCopied(true);
            }}
          >
            {copied ? 'コピーしたよ' : '結果をコピー'}
          </Button>
          <Button
            onClick={async () => {
              // サインアウトのときに呼ぶもの。残した返事と、送り待ちが消える
              await pwa.forget();
              clearResults();
            }}
          >
            最初からやり直す
          </Button>
        </Stack>
        <Muted>共有した写真や文字はどこにも保存されないよ。結果はこの端末の中だけに残るよ。</Muted>
      </Stack>
    </AppLayout>
  );
}
