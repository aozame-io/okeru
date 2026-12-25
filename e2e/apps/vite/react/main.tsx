import { startPwa } from '@okeru/okeru';
import { useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
const pwa = startPwa();
function App() {
  const s = useSyncExternalStore(pwa.subscribe, pwa.get);
  const [t, set] = useState('');
  return (
    <main>
      <h1>react</h1>
      <p id="s">{JSON.stringify(s)}</p>
      <button onClick={async () => set((await import('./late')).text)}>late</button>
      <i>{t}</i>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
