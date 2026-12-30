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
const steps = {
  'okeru first': async () => {
    globalThis.pwa = startPwa();
    await mock();
  },
  'msw first': async () => {
    await mock();
    globalThis.pwa = startPwa();
  },
  'no msw': () => {
    globalThis.pwa = startPwa();
  },
};
await steps[new URLSearchParams(location.search).get('order') ?? 'no msw']();
document.querySelector('#said').textContent = await globalThis.look();
