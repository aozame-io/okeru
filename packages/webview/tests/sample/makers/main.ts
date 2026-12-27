/** A small app as somebody makes it. It knows nothing of the test (../../makers.ts). */
import type { Handle } from '../file';

declare const showOpenFilePicker: () => Promise<Handle[]>;
declare const showSaveFilePicker: (options: { suggestedName: string }) => Promise<Handle>;

const at = (selector: string): HTMLElement => {
  const one = document.querySelector<HTMLElement>(selector);
  if (one === null) throw new Error(`there is no ${selector}`);
  return one;
};
const list = at('ul');
const notes = (): string[] => [...list.children].map((one) => one.textContent);
function show(all: readonly string[]): void {
  localStorage.setItem('notes', JSON.stringify(all));
  list.replaceChildren(
    ...all.map((text) => Object.assign(document.createElement('li'), { textContent: text })),
  );
}
const says = (text: string): void => {
  at('#state').textContent = text;
};
const on = (selector: string, task: () => Promise<void> | void): void => {
  at(selector).addEventListener('click', () => {
    void (async () => {
      try {
        await task();
      } catch (error) {
        says(error instanceof Error ? error.name : String(error));
      }
    })();
  });
};
show(JSON.parse(localStorage.getItem('notes') ?? '[]') as string[]);
at('form').addEventListener('submit', (event) => {
  event.preventDefault();
  const field = at('input');
  if (!(field instanceof HTMLInputElement)) return;
  show([...notes(), field.value]);
  field.value = '';
});
on('#open', async () => {
  const [handle] = await showOpenFilePicker();
  const file = await handle?.getFile();
  const text = (await file?.text()) ?? '';
  show(text.split('\n'));
  says(`opened ${file?.name ?? ''}`);
});
on('#save', async () => {
  const handle = await showSaveFilePicker({ suggestedName: 'notes.txt' });
  const into = await handle.createWritable();
  await into.write(notes().join('\n'));
  await into.close();
  says(`saved ${handle.name}`);
});
on('#clear', () => {
  // oxlint-disable-next-line no-alert -- 試験の道具が答えるところを見る
  if (confirm('Clear all notes?')) show([]);
});
on('#reload', () => location.reload());
on('#quit', () => window.close());
