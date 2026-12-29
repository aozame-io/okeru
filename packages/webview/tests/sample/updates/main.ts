/** An app that says to the test (../../update.ts) which version it is and what it knows of newer ones, and does what the test wants. */
import { startUpdates } from '../../../src/inPage';

/** Written into the app when it is built. */
declare const SERVER: string;
declare const VERSION: string;

const LEFT = 'left';
// Just before the page goes, each time. The version that comes after it reads which one that was, and how often it was told
addEventListener('pagehide', () => {
  const [, times = '0'] = localStorage.getItem(LEFT)?.split(' ') ?? [];
  localStorage.setItem(LEFT, `${VERSION} ${String(Number(times) + 1)}`);
});
const updates = startUpdates({ every: 0, ...(VERSION === '1.0.0' ? {} : { within: 1 }) });
const warned: string[] = [];
const { warn } = console;
console.warn = (...what: unknown[]) => {
  warned.push(what.map(String).join(' '));
  warn(...what);
};

async function say(): Promise<void> {
  const { ready, version, until } = updates.get();
  const left = localStorage.getItem(LEFT);
  const said = { is: VERSION, ready, version, until: until?.getTime(), left, warned };
  const answer = await fetch(SERVER, { method: 'POST', body: JSON.stringify(said) });
  const wanted = await answer.text();
  if (wanted === 'update') updates.update();
  if (wanted === 'close') close();
}
setInterval(() => {
  void say();
}, 500);
