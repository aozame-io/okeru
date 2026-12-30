import { setMenu } from '../../src/inPage';
import { pause, write, type Handle } from './file';

/** What the page hears, and what is selected in it at the end. */
type Heard = { keys: string; selected: string; at: string };

/** Lets a person look for words in the page (../find.ts). Each step ends with an `a`, which has to come to the page itself. */
export async function searches(handle: Handle): Promise<void> {
  document.body.innerHTML = `
    <p id="first">There is a needle in the hay.</p>
    <p id="second">Here is <b>another Nee</b>dle.</p>
    <div style="height: 300vh"></div>
    <p id="last">The last needle is far below.</p>`;
  const done: Record<string, unknown> = {};
  const step = async (next: string): Promise<Heard> => {
    getSelection()?.removeAllRanges();
    scrollTo(0, 0);
    let keys = '';
    const { promise, resolve } = Promise.withResolvers<true>();
    const hear = ({ key, ctrlKey, metaKey }: KeyboardEvent): void => {
      if (ctrlKey || metaKey || ['Control', 'Meta', 'OS'].includes(key)) return;
      keys += key;
      if (key === 'a') resolve(true);
    };
    addEventListener('keydown', hear, true);
    await write(handle, JSON.stringify({ ...done, next }));
    await Promise.race([promise, pause(40_000)]);
    removeEventListener('keydown', hear, true);
    const selection = getSelection();
    const at = selection?.anchorNode?.parentElement?.closest('[id]')?.id ?? '';
    const heard = { keys, selected: String(selection).toLowerCase(), at };
    done[next] = heard;
    return heard;
  };

  await step('find');
  const isWhole = handle.name === 'find.txt';
  // An app that looks for something itself
  const own = (event: KeyboardEvent): void => {
    if (event.key !== 'f') return;
    event.preventDefault();
    done['asked'] = true;
  };
  document.addEventListener('keydown', own);
  if (isWhole) await step('own');
  document.removeEventListener('keydown', own);
  await setMenu([{ label: 'Things', items: [{ role: 'copy' }] }]);
  if (isWhole) await step('menus');
  const onClick = (): void => {
    done['chosen'] = true;
  };
  await setMenu([{ label: 'Things', items: [{ label: 'Find', key: 'CmdOrCtrl+F', onClick }] }]);
  await step('line');
  await write(handle, JSON.stringify({ ...done, next: 'end' }));
  window.close();
}
