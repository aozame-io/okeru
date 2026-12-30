# What the app stores

`localStorage`, IndexedDB and the other places of the web work as in a browser, and what is in them stays when the window closes. You need no option for it. This page says where to put what, and when it can get lost.

| What                                       | Where to put it                     |
| ------------------------------------------ | ----------------------------------- |
| settings, drafts                           | `localStorage`                      |
| many entries, pictures                     | IndexedDB                           |
| passwords and tokens                       | [`setSecret()`](secrets.md)         |
| what the person has made and wants to keep | a [file that they choose](files.md) |
| files in a folder that the app knows       | [files by path](disk.md)            |

All windows of the app share `localStorage` and IndexedDB.

## Where it is on the computer

`io.example.app` stands for the `id` of your app:

| System  | Folder                                                                                                                              |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| macOS   | `~/Library/WebKit/io.example.app` for what the page stores, and `~/Library/Application Support/io.example.app` for what okeru notes |
| Windows | `%LOCALAPPDATA%\io.example.app`                                                                                                     |
| Linux   | `~/.local/share/io.example.app`                                                                                                     |

These files belong to the web view. Do not read or copy them from your code: their form may change with each version of the system. An app from the [Microsoft Store](store.md) has them in another place.

## What keeps it and what loses it

| What happens                     | What was stored                                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| a new version is installed       | stays                                                                                                              |
| the app is removed               | stays, and is there again after the app is installed anew. Windows removes it with an app from the Microsoft Store |
| the `id` of the app is changed   | is not found any more. With the old `id` it is back                                                                |
| the app is opened with `dev`     | is [another store](developing.md#what-is-different-from-the-finished-app)                                          |
| the person gets another computer | does not come along                                                                                                |

A new version of your app finds what an older one has stored. Write down the version of its form with it, so that you can tell.

## Let people save a copy

What matters should not be in the web view alone. Offer a copy as a file, and a way to take it back:

```ts
import type {} from '@okeru/webview/page';

export async function saveCopy(): Promise<void> {
  const file = await showSaveFilePicker({ suggestedName: 'notes-backup.json' });
  const writing = await file.createWritable();
  await writing.write(JSON.stringify({ version: 1, notes: localStorage.getItem('notes') ?? '[]' }));
  await writing.close();
}

export async function takeBack(): Promise<boolean> {
  const [file] = await showOpenFilePicker();
  const chosen = await file!.getFile();
  const copy = JSON.parse(await chosen.text());
  if (copy.version !== 1 || typeof copy.notes !== 'string') return false;
  localStorage.setItem('notes', copy.notes);
  return true;
}
```

Both fail with an `AbortError` when the person presses Cancel. Reload the page after `takeBack()`, or show the new notes yourself. Leave tokens out of the copy.
