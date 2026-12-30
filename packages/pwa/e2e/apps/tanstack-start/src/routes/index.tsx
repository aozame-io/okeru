import { startPwa } from '@okeru/pwa';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, useSyncExternalStore } from 'react';

const pwa = startPwa();
const first = pwa.get();

export const Route = createFileRoute('/')({ component: Home });

function Home() {
  const state = useSyncExternalStore(pwa.subscribe, pwa.get, () => first);
  const [text, set] = useState('');
  return (
    <main>
      <h1>home</h1>
      <p id="s">{JSON.stringify(state)}</p>
      <button onClick={async () => set((await import('../late.js')).text)}>late</button>
      <i>{text}</i>
      <Link to="/about">about</Link>
      <Link to="/news">news</Link>
    </main>
  );
}
