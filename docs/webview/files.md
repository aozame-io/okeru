# Open and save files

A page can touch only the files that the person chose, or opened the app with. An app that works with whole folders, such as an editor, can also use [files and folders by path](disk.md).

It uses the functions that Chrome and Edge have, also on macOS and Linux, whose web views do not have them.

## Open and save

```ts
// TypeScript does not know these functions yet
declare function showOpenFilePicker(): Promise<FileSystemFileHandle[]>;
declare function showSaveFilePicker(options?: {
  suggestedName?: string;
}): Promise<FileSystemFileHandle>;

let file: FileSystemFileHandle | undefined;

export async function open(): Promise<string> {
  [file] = await showOpenFilePicker();
  const chosen = await file!.getFile();
  return chosen.text();
}

export async function save(text: string): Promise<void> {
  file ??= await showSaveFilePicker({ suggestedName: 'notes.txt' });
  const writing = await file.createWritable();
  await writing.write(text);
  await writing.close();
}
```

The first `save()` asks where to, and the later ones write into the same file. When the person presses Cancel, the functions fail with an `AbortError`. Catch it, and do nothing.

These functions work in Chrome and Edge too, but not in Safari and Firefox. If the app also runs there, look whether `showOpenFilePicker` is there first, and offer `<input type="file">` and a link with `download` otherwise.

## A whole folder

```ts
declare function showDirectoryPicker(options?: {
  mode?: 'read' | 'readwrite';
}): Promise<FileSystemDirectoryHandle>;

export async function filesInFolder(): Promise<string[]> {
  const folder = await showDirectoryPicker();
  const names: string[] = [];
  for await (const [name] of folder.entries()) names.push(name);
  return names;
}
```

The page can read and write all that lies in the folder.

The handle of a folder cannot be stored in IndexedDB on any system. To use the same folder the next time, see [`chooseFolder({ remember: true })`](disk.md#open-the-last-folder-again).

## Files that the app opens

Say in the manifest which kinds of files the app opens. Once it is [installed](installer.md), the file manager offers it for them:

```json
{
  "name": "Notes",
  "file_handlers": [{ "action": "/", "accept": { "text/plain": [".txt"] } }]
}
```

The page gets them through `launchQueue`. `onReceived()` of `@okeru/pwa` reads it for you, and works in the window as in the browser:

```ts
import { onReceived } from '@okeru/pwa';

onReceived(async ({ files }) => {
  const [file] = files;
  if (file !== undefined) document.querySelector('textarea')!.value = await file.text();
});
```

`handles` has what you need to [save into the opened file](../pwa/sharing.md#save-into-an-opened-file).

## Ask before something is lost

```ts
let isSaved = true;
document.querySelector('textarea')!.addEventListener('input', () => {
  isSaved = false;
});
addEventListener('beforeunload', (event) => {
  if (!isSaved) event.preventDefault();
});
```

The window then asks before it closes. Set `isSaved` back to `true` once the text is written.

Files dropped on the window, and files you send to a server, are in [In the window](in-the-window.md).
