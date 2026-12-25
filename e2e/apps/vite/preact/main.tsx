/** @jsxImportSource preact */
import { onReceived, startPwa } from '@okeru/okeru';
import { render } from 'preact';
import { useState, useEffect } from 'preact/hooks';
const pwa = startPwa();
function App() {
  const [s, setS] = useState(pwa.get());
  useEffect(() => pwa.subscribe(setS), []);
  const [t, set] = useState('');
  const [shared, setShared] = useState('');
  useEffect(() => onReceived(({ url, files }) => setShared(`${url} ${files[0]?.name}`)), []);
  return (
    <main>
      <h1>preact</h1>
      <p id="s">{JSON.stringify(s)}</p>
      <button onClick={async () => set((await import('./late')).text)}>late</button>
      <i>{t}</i>
      <b>{shared}</b>
    </main>
  );
}
render(<App />, document.getElementById('root')!);
