# After a crash or a hang

The page in a window runs in a process of its own. When it crashes or hangs, the app goes on, and okeru brings the page back. You do
not have to set anything:

| What happens                               | The window                                                                                                         |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| The page crashes                           | reloads it by itself. The other windows are left alone                                                             |
| It crashes three times in five minutes     | stops reloading, and asks the person whether to open it again or to close it                                       |
| It does not respond for 10 seconds or more | asks the person whether to wait or to reload it. If it responds in the meantime, it goes on. If not, it asks again |

A page that hangs is never reloaded without asking. It may only be busy, and what the person has typed would be lost. How long it
takes until they are asked depends on the system. Windows and Linux notice it when the person uses the window that hangs.

## Bring back what was typed

What is only in variables is lost when the page is reloaded. Save what matters each time it changes, and read it when the page
opens. This example also shows a note (`#reloaded`) when the page has been reloaded:

```ts
import { whyReloaded } from '@okeru/webview/page';

const editor = document.querySelector<HTMLTextAreaElement>('#editor')!;
const notice = document.querySelector<HTMLElement>('#reloaded')!;

editor.value = localStorage.getItem('draft') ?? '';

let timer: ReturnType<typeof setTimeout> | undefined;
editor.addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(() => localStorage.setItem('draft', editor.value), 500);
});

// <p id="reloaded" hidden>
notice.hidden = (await whyReloaded()) === undefined;
```

- Remove the draft with `localStorage.removeItem('draft')` once it is saved to a file
- All windows share `localStorage`. If your app opens several, put something like the ID of the document into the key
- For large content, use IndexedDB instead
- The file that the app was opened with comes through `launchQueue` again. Files chosen in a dialog have to be chosen again

## Find out why

`whyReloaded()` says why okeru has reloaded the page:

| Value       | Meaning                                                              |
| ----------- | -------------------------------------------------------------------- |
| `'crashed'` | the page crashed                                                     |
| `'frozen'`  | the page did not respond, and the person chose to reload it          |
| `undefined` | anything else, such as a normal start or a reload by the page itself |

In a browser it is always `undefined`. okeru sends no reports of crashes anywhere. To keep a record on the
person's computer, turn on the [error log](error-log.md).

## Limits

- When only an iframe of another site crashes, nothing is reloaded
- [The window for developing](developing.md) does not ask about a page that hangs. It cannot tell that from a page that is paused in
  the debugger
- On macOS, only the window in front is checked
