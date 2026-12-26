import { HomeIcon, SettingsIcon } from '@najimu/icons/hono';
import { AppLayout, BottomNav, NavList, Stack } from '@najimu/ui/hono';
import { useEffect, useState } from 'hono/jsx/dom';

import { load, save, type Data } from './data';
import { Month } from './Month';
import { PwaNotices } from './PwaNotices';
import { Settings } from './Settings';

const PAGES = [
  { title: '今月', href: '#/', icon: <HomeIcon /> },
  { title: '設定', href: '#/settings', icon: <SettingsIcon /> },
];

/** ページは # のあとで分ける。ファイルが 1 つなので、どのページもつながらずに開ける */
function useHash(): string {
  const [hash, setHash] = useState(location.hash || '#/');
  useEffect(() => {
    const look = (): void => setHash(location.hash || '#/');
    addEventListener('hashchange', look);
    return () => removeEventListener('hashchange', look);
  }, []);
  return hash;
}

export function App() {
  const hash = useHash();
  const [data, setData] = useState(load);
  const change = (next: Data): void => {
    save(next);
    setData(next);
  };
  const pages = PAGES.map((page) => ({ ...page, current: page.href === hash }));
  return (
    <AppLayout
      title="家計簿"
      width="m"
      nav={<NavList label="ページ" items={pages} />}
      tabs={<BottomNav label="ページ" items={pages} />}
    >
      <Stack>
        <PwaNotices />
        {hash === '#/settings' ? (
          <Settings data={data} onChange={change} />
        ) : (
          <Month data={data} onChange={change} />
        )}
      </Stack>
    </AppLayout>
  );
}
