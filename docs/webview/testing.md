# Test your app

`@okeru/webview/test` opens the app in its real window and uses it from a test, in the same way on macOS, Windows and Linux. It works with every
test runner. This is one for `bun test`:

```ts
import { expect, test } from 'bun:test';

import { open } from '@okeru/webview/test';

test('a note is kept', async () => {
  await using app = await open({ app: 'native' });
  const page = await app.window();
  await page.fill('input[name=note]', 'milk');
  await page.press('Enter');
  expect(await page.text('li')).toBe('milk');

  app.choose('notes.txt');
  await page.click('#save');
  await page.text('#state', 'saved');
});
```

- `click()`, `fill()` and `text()` wait for what they name, for up to 10 seconds. `text()` also waits until the text has the second word in it.
  `evaluate()` runs a function in the page
- `app.choose()` says which files or which folder the person chooses in the next `showOpenFilePicker()`, `showSaveFilePicker()` or `showDirectoryPicker()`, and `page.answer(true)` what
  they say to the next `confirm()`. Without them, they press Cancel. `page.said()` has what they were asked
- `app.window()` gives the next window, and `app.ended` the exit code
- The test uses a copy of the app, which begins with nothing stored. What you hand out has no way in for a test
- The clicks come from the page, not from a mouse. What needs a real one, such as a fullscreen page, does not work, and neither do
  `showDirectoryPicker()` and `<input type="file">`. In the copy, a Content Security Policy is loosened just enough for the test
- It can use up to five windows of the app at a time
- On a Linux without a screen, put `xvfb-run -a` before the command of the test

## Without your server, with MSW

[MSW](https://mswjs.io) (Mock Service Worker) answers the requests of the page in place of your server. In the window it works as it is, with the same code as [in the browser](../pwa/testing.md#without-your-server-with-msw). There it needs no service worker, so `mockServiceWorker.js` is not used.

- `fetch()` and `XMLHttpRequest` are answered, also for addresses that are not in [`connect`](connect.md)
- `appFetch()` is not, when it goes to another server: the window sends that request, and MSW does not see it. Use `fetch()` where you want an answer of MSW
