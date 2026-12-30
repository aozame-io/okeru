# Files and folders by path

For an app that works with whole folders, such as an editor or a file manager. The page lists, reads, writes, moves and deletes by path, and hears of what changes.

An app that only opens a file and saves it does not need this. See [Open and save files](files.md).

## Turn it on

It works only in an app that was made with `files`:

```sh
bunx @okeru/webview dist --id io.example.app --allow "files=To edit the files in your folders"
```

macOS shows the text after `=` when the app first goes into Documents, Downloads and the like.

The page uses the functions of `@okeru/webview/files`:

```ts
import { chooseFolder, listFolder, readText, writeFile } from '@okeru/webview/files';

const folder = await chooseFolder();
if (folder !== undefined) {
  const entries = await listFolder(folder, { deep: true, skip: ['.git', 'node_modules'] });
  const file = entries.find(({ kind, name }) => kind === 'file' && name.endsWith('.md'));
  if (file !== undefined) {
    const text = await readText(file.path);
    await writeFile(file.path, text.trimEnd() + '\n');
  }
}
```

All functions are in the [API](api/files.md). A browser has nothing like them, so there they fail with a `NotSupportedError`.

## What the app can reach

With `files` alone, the app reaches two things:

- The files and folders that the person chose, with all that is in the folders
- A folder of the app's own. `placeOf('data')` gives its path

Anywhere else, the functions fail with a `NotAllowedError`.

Name the folders that the app uses without asking the person. Reading and writing are separate, and a folder for writing can be read, too.

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    allow: { files: 'To edit the files in your folders' },
    files: { read: ['pictures'], write: ['documents/Notes'] },
  },
});
```

On the command line, it is `--read pictures --write documents/Notes`. These can be named:

| Value                                                                                      | What it opens                                                |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| `desktop`, `documents`, `downloads`, `home`, `music`, `pictures`, `temp`, `videos`, `data` | The folder that each system has for it                       |
| `documents/Notes` and the like                                                             | A folder in one of them                                      |
| `/srv/shared`, `D:\shared` and the like                                                    | A folder by its whole path                                   |
| `all`                                                                                      | Everything. Write it without an array, such as `read: 'all'` |

The app never reaches more than the system lets the person's account reach.

## Careful: a mistake in the page costs more

When somebody gets their code into the page of such an app, that code can read and change every file that the app can reach. With `all`, that is nearly every file on the computer, and `write: 'all'` (or `home`) is as good as running programs: whoever can write there can also write what the system starts by itself. Name only the folders that you need.

This is how okeru keeps the page inside:

- Only the page that comes with the app can call the functions. Other sites and frames cannot
- A path with `..` is refused, and a symbolic link is followed only when it leads to somewhere the app can reach
- The files of the app itself, and the place where its settings and site data are kept, are never written, even with `all`

This it cannot prevent:

- Reading and writing that you did not intend, among the files that the app can reach. Do what any web app has to do: never show HTML from outside as it is, and limit where scripts come from with a [CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP)
- What a command does, in an app that can run any command. A command reads and writes files whatever is named here

## Open the last folder again

```ts
import { chooseFolder, infoOf, remembered } from '@okeru/webview/files';

export async function openLast(): Promise<string | undefined> {
  const [last] = await remembered();
  if (last !== undefined && (await infoOf(last)) !== undefined) return last;
  return chooseFolder({ remember: true });
}
```

What the person chose with `remember` can be reached the next time, too. `remembered()` gives the newest first. `forget(path)` ends it.

## Hear of changes

```ts
import { watchFolder } from '@okeru/webview/files';

export function watch(folder: string, reload: () => void): Promise<() => void> {
  return watchFolder(
    folder,
    ({ changes, isLost }) => {
      if (isLost) reload();
      else for (const { path, kind } of changes) console.log(kind, path);
    },
    { skip: ['.git', 'node_modules'] },
  );
}
```

It watches the folders in the folder, too. Changes that come shortly after one another come together. The function that you get ends it.

- `kind` is `made`, `changed` or `gone`. A new name is two changes: `gone` and `made`
- When too much changes at once, `isLost` is `true` and `changes` is empty. List the folder again
- Linux has a limit on how many folders are watched. Leave out what you do not need with `skip`. Above the limit, `watchFolder()` fails
- In a folder on the network, changes made on another computer may not be told

## Write bit by bit

Give `writeFile()` a `ReadableStream`, and what comes is written bit by bit. The file can be larger than the memory. The pieces are text, bytes or a `Blob`:

```ts
import { streamFile, writeFile } from '@okeru/webview/files';

export async function pack(path: string): Promise<void> {
  const small = streamFile(path).pipeThrough(new CompressionStream('gzip'));
  await writeFile(`${path}.gz`, small);
}
```

The body of an answer from [`appFetch()`](fetch.md) is such a stream, too, so you can store a download as it comes.

Without `append`, the file has the new content only once all of it is there. When the stream fails, or the page is closed or loaded again, the old file is as it was, and nothing is left beside it. A file with a name like `.okeru-….part` can stay only when the app itself is ended by force, or when the folder is moved while it is written.

## Save without losing anything

`writeFile()` writes to another file first and then puts it in the place of the old one. When something fails on the way, the old file is as it was. With `append`, it writes to the end of the file itself. When a stream fails then, the pieces that came before stay in the file.

To keep what another app has written since, pass the time from when you read the file as `unlessChangedSince`. If the file has been written since, nothing is written, and it fails with a `VersionError`:

```ts
import { infoOf, readText, writeFile } from '@okeru/webview/files';

let modified = 0;

export async function open(path: string): Promise<string> {
  modified = (await infoOf(path))?.modified ?? 0;
  return readText(path);
}

export async function save(path: string, text: string): Promise<void> {
  try {
    modified = await writeFile(path, text, { unlessChangedSince: modified });
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'VersionError')) throw error;
    if (confirm('Another app has changed this file. Write over it?'))
      modified = await writeFile(path, text);
  }
}
```

## Delete

`moveToTrash()` puts a file or a folder into the trash, from where the person can take it back. This is the one to use. When a file is too large for the trash, or the drive has none, Windows asks the person whether to delete it for good.

`deleteForever()` deletes for good, without asking.

A folder that is named in `files`, and any folder around it, can be neither moved nor deleted.

## Many files, and large ones

- To get all that is in a folder, use `deep` instead of one `listFolder()` for each folder. A list of 30,000 files took about 0.1 seconds, measured on a Linux machine used for development
- Read many small files at once with `readFiles()`
- Read a large file piece by piece with `streamFile()`, and only a part of one with `readFile(path, { from, length })`
- The functions do not work in a worker. Read in the page, and hand the bytes over with `postMessage(bytes, [bytes.buffer])`

## To and from handles

For a library that takes the `FileSystemFileHandle` or `FileSystemDirectoryHandle` of the web, use what `openFile(path)` and `openFolder(path)` give. `pathOf(handle)` gives the path of a file or folder that the person chose.

The handles of okeru cannot be stored in IndexedDB, nor sent to another window or a worker with `postMessage()`. Hand over the path instead.

## What differs between systems

- Paths have `\` on Windows and `/` on macOS and Linux. When you use the `path` that `listFolder()` gives, you need not care
- macOS asks the person when the app first goes into Desktop, Documents, Downloads, an external drive or a folder on the network that the person has not chosen
- On macOS, names with accents or Japanese voiced marks may come in decomposed form (NFD). Before you compare names, use `normalize()` on both
- On Windows, a name that ends in `.` or a space is refused, and so is one with a character that Windows does not allow in names, such as `*` or `?`
