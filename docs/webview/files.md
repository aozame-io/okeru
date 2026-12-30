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

Each file opens in a window of its own, at the page in `action`. [One window](links.md#stay-in-one-window) can take them all instead. The page gets them through `launchQueue`. `onReceived()` of `@okeru/pwa` reads it for you, and works in the window as in the browser:

```ts
import { onReceived } from '@okeru/pwa';

onReceived(async ({ files }) => {
  const [file] = files;
  if (file !== undefined) document.querySelector('textarea')!.value = await file.text();
});
```

A folder comes in the same way, as when somebody runs `notes ./my-folder`. It is a `FileSystemDirectoryHandle` among the `files` of `launchQueue`:

```ts
declare const launchQueue: {
  setConsumer(consumer: (launch: { files: FileSystemHandle[] }) => void): void;
};

launchQueue.setConsumer(({ files: [first] }) => {
  if (first?.kind === 'directory') console.log(`the folder ${first.name}`);
});
```

`onReceived()` is for files. Do not use both, for the page has only one place that is told.

`handles` has what you need to [save into the opened file](../pwa/sharing.md#save-into-an-opened-file).

### Files that were opened last

An app with `file_handlers` needs nothing more for this: the files and folders that the person opened or saved with it are in the menu of its icon, in the taskbar of Windows and the Dock of macOS. On Linux they are among the recent files of the desktop. The app opens what the person chooses there as above.

Your app has nothing to do with this list. People take a file out of it in the menu on Windows, and turn off the whole list in the settings of their system. Files that your page finds in a folder on its own are not in it.

## The same file in two windows

People can open one file in several windows, and change it in another app at the same time. When `close()` finds that the file has changed since your page last read or wrote it, the window asks whether to replace it. If the person says no, `close()` fails with an `AbortError`, and the file stays as the other one left it.

This is only in the window: Chrome and Edge write over it without a question. To show the changes yourself, compare `lastModified` before you save:

```ts
export async function isChanged(handle: FileSystemFileHandle, opened: File): Promise<boolean> {
  const now = await handle.getFile();
  return now.lastModified !== opened.lastModified;
}
```

`getFile()` counts as reading, so the window does not ask after it. Your page then has to.

## In the menu of a file

A click on a file with the other button of the mouse, in Explorer or in the Finder, shows a menu of the system. `fileMenu` puts entries of your app into it, for the files that you name:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    fileMenu: [{ name: 'Resize with Photos', url: '/resize', files: ['.png', '.jpg'] }],
  },
});
```

The `name` can be [in many languages](languages.md). The page at `url` gets the file through `launchQueue` or `onReceived()`, as above. Every file opens a window of its own.

| System  | Where the entry is                                                                    |
| ------- | ------------------------------------------------------------------------------------- |
| Windows | in the menu of the file. On Windows 11 under **Show more options**, or with Shift+F10 |
| macOS   | in the menu of the file, under **Services** or **Quick Actions**                      |
| Linux   | nowhere                                                                               |

- **It is there once the app is [installed](installer.md)**, and gone when the app is removed. On macOS the app has to be in **Applications**, and it may take one start of the app. The person can switch the entry off in the settings of the keyboard, under **Services**
- **Windows 11** has the first page of the menu only for apps with a [package identity](https://blogs.windows.com/windowsdeveloper/2021/07/19/extending-the-context-menu-and-share-dialog-in-windows-11/), which takes a signed package of its own. okeru does not make one
- **Linux** has no common way for this: every file manager has its own. There the app is offered under **Open with**, by `file_handlers`
- The page gets the file that was chosen, and nothing else in the folder
- There can be 16 entries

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
