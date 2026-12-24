'use client';
import { startPwa } from 'okeru';
import { useState, useSyncExternalStore } from 'react';
const pwa = startPwa();
const first = pwa.get();
export function Status() {
  const s = useSyncExternalStore(pwa.subscribe, pwa.get, () => first);
  const [t, set] = useState('');
  return (
    <>
      <p id="s">{JSON.stringify(s)}</p>
      <button onClick={async () => set((await import('./late')).text)}>late</button>
      <i>{t}</i>
    </>
  );
}
