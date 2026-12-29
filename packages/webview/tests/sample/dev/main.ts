/** Tells the server what it is and what it sees, and again each time something has changed (../../dev.ts). */
// @ts-expect-error -- Vite の型は依存に入れない
import './main.css';
import { isInWindow } from '@okeru/webview/page';

import { text } from './text';

/** Another one after each time that the page is loaded. */
const load = crypto.randomUUID();
const at = document.querySelector('h1');
async function tell(now: string): Promise<void> {
  const style = at === null ? undefined : getComputedStyle(at);
  const answer = await fetch('/~said?a=b', {
    method: 'POST',
    body: JSON.stringify({
      load,
      text: now,
      page: at?.textContent,
      origin: location.origin,
      isInWindow: isInWindow(),
      colours: [style?.color, style?.backgroundColor],
    }),
  });
  if ((await answer.text()) === 'close') window.close();
}
// oxlint-disable-next-line typescript/no-unnecessary-condition -- ビルドしたページには無い
import.meta.hot?.accept('./text', (now?: { text: string }) => void tell(now?.text ?? ''));
void tell(text);
