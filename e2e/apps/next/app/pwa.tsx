'use client';
import { onReceived, startPwa } from '@okeru/okeru';
import { useEffect, useState, useSyncExternalStore } from 'react';
const pwa = startPwa();
const first = pwa.get();
export function Status() {
  const s = useSyncExternalStore(pwa.subscribe, pwa.get, () => first);
  const [t, set] = useState('');
  const [shared, setShared] = useState('');
  useEffect(() => onReceived(({ url, files }) => setShared(`${url} ${files[0]?.name}`)), []);
  return (
    <>
      <p id="s">{JSON.stringify(s)}</p>
      <button onClick={async () => set((await import('./late')).text)}>late</button>
      <i>{t}</i>
      <b>{shared}</b>
    </>
  );
}
