import { startPwa } from '@okeru/okeru';

const pwa = startPwa();
document.querySelector('button').addEventListener('click', async () => {
  const { text } = await import('./late');
  document.querySelector('i').textContent = text;
});
const draw = new Worker(new URL('draw.js', import.meta.url), { type: 'module' });
draw.addEventListener('message', ({ data }) => {
  document.querySelector('h1').textContent = data;
  pwa.subscribe((state) => {
    document.querySelector('#s').textContent = JSON.stringify(state);
  });
});
