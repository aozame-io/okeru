import { startPwa } from '@okeru/pwa';

const say = (selector: string, text: string): void => {
  document.querySelector(selector)?.replaceChildren(text);
};
startPwa().subscribe(({ installed, ready }) => {
  say('#state', `installed: ${String(installed)}, ready: ${String(ready)}`);
});

const note = document.querySelector('input');
if (note !== null) {
  note.value = localStorage.getItem('note') ?? '';
  note.addEventListener('change', () => {
    localStorage.setItem('note', note.value);
    say('#kept', note.value);
  });
}
