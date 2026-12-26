import { startPwa } from '@okeru/pwa';
startPwa().subscribe((s) => {
  document.querySelector('#s')!.textContent = JSON.stringify(s);
});
document.querySelector('button')!.onclick = async () => {
  document.querySelector('i')!.textContent = (await import('./late')).text;
};
