/** okeru が教えてくれる状態を、Soroe の部品で見せる。更新・オフライン・入れ方の 3 つ */
import { Button, Notice, Stack } from '@soroe/ui/hono';
import { useState, useSyncExternalStore } from 'hono/jsx/dom';
import { startPwa } from 'okeru';

const pwa = startPwa();
const LATER = 'okeru-budget:install-later';
const BY_HAND = {
  ios: '共有ボタンから「ホーム画面に追加」を選んでね。',
  mac: '「ファイル」のメニューから「Dock に追加」を選んでね。',
  browser: 'Safari か Chrome で開き直すと入れられるよ。',
} as const;

export function PwaNotices() {
  const { ready, online, way, installed } = useSyncExternalStore(pwa.subscribe, pwa.get, pwa.get);
  const [later, setLater] = useState(() => localStorage.getItem(LATER) !== null);
  return (
    // 読み上げのために、中身が無いときも置いておく
    <div role="status">
      <Stack>
        {ready && (
          <Notice title="新しい版があるよ" actions={<Button onClick={pwa.update}>更新する</Button>}>
            書きかけのものを残してから押してね。
          </Notice>
        )}
        {!online && <Notice>オフラインだよ。このまま使って大丈夫。</Notice>}
        {way !== undefined && !installed && !later && (
          <Notice
            title="アプリとして入れられるよ"
            actions={way === 'prompt' && <Button onClick={() => void pwa.install()}>入れる</Button>}
            onClose={() => {
              localStorage.setItem(LATER, 'yes');
              setLater(true);
            }}
          >
            {way === 'prompt' ? 'ホーム画面から、すぐに開けるようになるよ。' : BY_HAND[way]}
          </Notice>
        )}
      </Stack>
    </div>
  );
}
