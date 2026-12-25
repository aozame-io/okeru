# Sharing and files

An installed app can be in the share menu of the device, and open files.

Chromium does this: sharing on Android and desktops, files on desktops. Safari and Firefox do not offer the
app, and nothing happens there. The share menu of a real phone, and opening a file from the desktop, have not
been tried: the tests send the same form as a browser does.

## Say it in the manifest

This is a whole `manifest.webmanifest`. The names in `params` are up to you:

```json
{
  "name": "Notes",
  "share_target": {
    "action": "/share",
    "method": "POST",
    "enctype": "multipart/form-data",
    "params": {
      "title": "title",
      "text": "text",
      "url": "url",
      "files": [{ "name": "files", "accept": ["image/*"] }]
    }
  },
  "file_handlers": [{ "action": "/open", "accept": { "text/markdown": [".md"] } }]
}
```

`/share` and `/open` are pages of your app. Both have to exist, or be opened by your single-page app.

## Take it in the page

```ts
import { onReceived } from '@okeru/okeru';

onReceived(async ({ how, title, text, url, files }) => {
  const names = files.map(({ name }) => name).join(', ');
  localStorage.setItem('last', `${how}: ${title} ${text} ${url} ${names}`);
});
```

In React: `useEffect(() => onReceived(…), [])`.

- What was shared stays on the device until your listener is done, also without a network. **When the listener
  throws, it comes again** on the next visit, for up to a day. Save everything or nothing, so that a second
  try does not save half of it twice
- Wait for the saving inside the listener (`await`). What is only started there is not waited for
- `how` is `'shared'` or `'opened'`
- Android puts a shared address into the text, so `url` is found there too
- What is shared can be anything, from any app. Show it as text, not as HTML
- An app that does not call `onReceived()` gets the form at its server, as without okeru

The sample app [album](https://github.com/aozame-io/okeru/blob/main/examples/album/src/App.tsx) keeps shared pictures in this way.

## Save into an opened file

`handles` are there for opened files, in the order of `files`:

```ts
import { onReceived } from '@okeru/okeru';

onReceived(async ({ handles }) => {
  const [handle] = handles;
  if (handle === undefined) return;
  const writing = await handle.createWritable();
  await writing.write('the new text');
  await writing.close();
});
```

The browser asks the person before the first write.

## Share from your app

okeru has nothing for this, because the browser does it in one line, from a press on a button:
`navigator.share({ url: location.href })`.
