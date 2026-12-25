import { startPwa } from '@okeru/okeru';
import { useState, useSyncExternalStore } from 'hono/jsx';
import { render } from 'hono/jsx/dom';
const pwa = startPwa();
const first = pwa.get();
function App() {
  const s = useSyncExternalStore(pwa.subscribe, pwa.get, () => first);
  const [t, set] = useState('');
  return (
    <main>
      <h1>hono</h1>
      <p id="s">{JSON.stringify(s)}</p>
      <button onClick={async () => set((await import('./late')).text)}>late</button>
      <i>{t}</i>
    </main>
  );
}
render(<App />, document.getElementById('root')!);
