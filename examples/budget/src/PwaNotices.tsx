import { startPwa } from '@okeru/okeru';
/** okeru が教えてくれる状態を、Soroe の部品で見せる。更新・オフライン・入れ方の 3 つ */
import { Button, Dialog, DialogActions, InstallSteps, Notice, Stack } from '@soroe/ui/hono';
import { useState, useSyncExternalStore } from 'hono/jsx/dom';

const pwa = startPwa();
const LATER = 'okeru-budget:install-later';
const STEPS = 'install-steps';

export function PwaNotices() {
  const { ready, online, way, installed } = useSyncExternalStore(pwa.subscribe, pwa.get, pwa.get);
  const [later, setLater] = useState(() => localStorage.getItem(LATER) !== null);
  return (
    <>
      {/* 読み上げのために、中身が無いときも置いておく */}
      <div role="status">
        <Stack>
          {ready && (
            <Notice
              title="新しい版があるよ"
              actions={<Button onClick={pwa.update}>更新する</Button>}
            >
              書きかけのものを残してから押してね。
            </Notice>
          )}
          {!online && <Notice>オフラインだよ。このまま使って大丈夫。</Notice>}
          {way !== undefined && !installed && !later && (
            <Notice
              title="アプリになるよ"
              actions={
                way === 'prompt' ? (
                  <Button onClick={() => void pwa.install()}>入れる</Button>
                ) : (
                  way !== 'browser' && <Button opens={STEPS}>入れ方を見る</Button>
                )
              }
              onClose={() => {
                localStorage.setItem(LATER, 'yes');
                setLater(true);
              }}
            >
              {way === 'browser'
                ? 'Safari か Chrome で開き直すと入れられるよ。'
                : 'ホーム画面から、すぐに開けるようになるよ。'}
            </Notice>
          )}
        </Stack>
      </div>
      {(way === 'ios' || way === 'mac') && (
        // Safari には入れるためのボタンが無く、メニューから入れてもらう
        <Dialog id={STEPS} title="アプリとして入れる">
          <InstallSteps way={way} />
          <DialogActions>
            <Button closes={STEPS}>閉じる</Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  );
}
