import { Button } from '@najimu/ui/hono';
import { useEffect } from 'hono/jsx/dom';

import { CheckCard } from '../CheckCard';
import { pwa, usePwa } from '../pwa';
import { passed } from '../results';

const STEPS = {
  prompt: ['下の「インストール」を押す', 'ホーム画面のアイコンから開く'],
  ios: [
    'Safari の共有ボタン（四角から上向きの矢印）を押す',
    '「ホーム画面に追加」を選んで「追加」を押す',
    'ホーム画面のアイコンから開く',
  ],
  mac: ['Safari のメニューの「ファイル」から「Dock に追加」を選ぶ', 'Dock のアイコンから開く'],
  browser: ['まず Safari か Chrome で開き直す（上の案内を見てね）'],
} as const;

export function Install() {
  const { way, installed } = usePwa();
  useEffect(() => {
    if (installed) passed('install');
  }, [installed]);
  return (
    <CheckCard
      check="install"
      steps={[
        ...(way === undefined
          ? [
              'ブラウザのメニューから「ホーム画面に追加」か「インストール」を選ぶ',
              'アイコンから開く',
            ]
          : STEPS[way]),
      ]}
      success="アドレスの欄が無い、アプリの画面で開く"
    >
      {way === 'prompt' && (
        <Button emphasis="strong" onClick={() => void pwa.install()}>
          インストール
        </Button>
      )}
    </CheckCard>
  );
}
