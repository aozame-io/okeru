import { startPwa } from '@okeru/pwa';

const mock = async () => {
  const { worker } = await import('./mocks.js');
  await worker.start({ quiet: true, onUnhandledRequest: 'bypass' });
};
globalThis.look = async () => {
  const answer = await fetch('/api/word');
  const isJson = answer.headers.get('content-type')?.includes('json');
  return answer.ok && isJson ? answer.json() : 'nothing';
};
const order = new URLSearchParams(location.search).get('order');
if (order === 'msw first') await mock();
globalThis.pwa = startPwa();
if (order === 'okeru first') await mock();
document.querySelector('#said').textContent = await globalThis.look();
