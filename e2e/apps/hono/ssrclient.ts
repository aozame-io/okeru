import { startPwa } from 'okeru';
startPwa().subscribe((s) => {
  document.querySelector('#s')!.textContent = JSON.stringify(s);
});
