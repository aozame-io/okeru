import { startPwa } from '@okeru/pwa';
import { Words } from '@okeru/wasm/words';

const show = (where: string, text: string): void => {
  document.querySelector(where)!.textContent = text;
};
const pwa = startPwa();
document.querySelector('button')!.addEventListener('click', async () => {
  const { text } = await import('./late');
  show('i', text);
});
const words = new Words('one two');
// 画面とは別のスレッドでも、同じように使う
const count = new Worker(new URL('count.ts', import.meta.url), { type: 'module' });
count.addEventListener('message', ({ data }) => {
  show('h1', `${words.say()}, ${data} lines`);
  pwa.subscribe((state) => {
    show('#s', JSON.stringify(state));
  });
});
// WASM が始まるより先に送っても、届く
count.postMessage('a\nb');
