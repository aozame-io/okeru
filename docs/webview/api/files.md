# Functions for files

All come from `@okeru/webview/files`, and need `--allow files`. For how to use them, see [Files and folders by path](../disk.md).

All but `streamFile()` give a promise.

## Choosing, and what can be reached

| Function                     | What it does                                                                                                                                                                                  |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chooseFolder({ remember })` | Asks the person for a folder, and gives its path. `undefined` when they press Cancel                                                                                                          |
| `chooseFiles(options)`       | Asks the person for files, and gives their paths, or an empty array when they press Cancel. The options are `several` (more than one), `types` (as for `showOpenFilePicker()`) and `remember` |
| `remembered()`               | The paths that were chosen with `remember`, the newest first                                                                                                                                  |
| `forget(path)`               | The app can no longer reach what was chosen                                                                                                                                                   |
| `placeOf(name)`              | The path of `documents`, `data` and the like. `undefined` where there is none                                                                                                                 |

## Listing and watching

| Function                                | What it does                                                                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `listFolder(path, { deep, skip })`      | What is in a folder. `deep` goes into the folders in it, but not through links. What has a name in `skip` is left out. It fails above a million entries |
| `infoOf(path)`                          | What there is at a path, or `undefined` where there is nothing                                                                                          |
| `watchFolder(path, onChange, { skip })` | Tells of changes, and gives the function that ends it. A window watches up to 64 folders at the same time                                               |

`listFolder()` and `infoOf()` give these:

| Property   | What it is                                                                                      |
| ---------- | ----------------------------------------------------------------------------------------------- |
| `path`     | The path                                                                                        |
| `name`     | The name                                                                                        |
| `kind`     | `file`, `folder` or `other` (a device, or a link to where the app cannot go)                    |
| `size`     | In bytes. `0` for a folder                                                                      |
| `modified` | When it was last written, in milliseconds                                                       |
| `isLink`   | Whether it is a symbolic link. `kind`, `size` and `modified` are then those of what it leads to |
| `isUnread` | `true` for a folder that the system did not let the app look into. Only from `listFolder()`     |

## Reading and writing

| Function                           | What it does                                                                                                                                                                                                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `readText(path)`                   | The file as UTF-8 text                                                                                                                                                                                                                     |
| `readFile(path, { from, length })` | The file as a `Uint8Array`, up to 2 GB at once                                                                                                                                                                                             |
| `readFiles(paths)`                 | Several files at once, up to 2 GB together. `undefined` for each that cannot be read                                                                                                                                                       |
| `streamFile(path)`                 | A `ReadableStream` of 1 MB pieces                                                                                                                                                                                                          |
| `writeFile(path, data, options)`   | Writes text, bytes, a `Blob` or a `ReadableStream` of these, and gives when it was written. `append` adds to the end. With `unlessChangedSince`, it fails with a `VersionError` when the file was last written at any other time than that |

## Making, moving and deleting

| Function                      | What it does                                                        |
| ----------------------------- | ------------------------------------------------------------------- |
| `makeFolder(path)`            | Makes a folder, and the folders on the way to it                    |
| `move(from, to, { replace })` | Moves or renames. `to` is the new path, not the folder to put it in |
| `copy(from, to, { replace })` | Copies. A folder is copied with all that is in it                   |
| `moveToTrash(path)`           | Puts it into the trash                                              |
| `deleteForever(path)`         | Deletes it for good. A folder goes with all that is in it           |
| `showInFolder(path)`          | Shows it in the Finder, the Explorer or the file manager            |

When there is something at `to`, they fail with an `InvalidModificationError`. With `replace`, a file takes the place of a file. A folder is never replaced.

## Handles

| Function                       | What it does                                                       |
| ------------------------------ | ------------------------------------------------------------------ |
| `openFile(path)`               | Gives a `FileSystemFileHandle`                                     |
| `openFolder(path)`             | Gives a `FileSystemDirectoryHandle`                                |
| `pathOf(handle, { remember })` | The path of a handle. `undefined` when it is not a handle of okeru |

## Errors

| `name`                     | Why                                                                                 |
| -------------------------- | ----------------------------------------------------------------------------------- |
| `NotAllowedError`          | It is outside of what the app can reach, or the system does not let the app have it |
| `NotFoundError`            | There is nothing                                                                    |
| `TypeMismatchError`        | It is a folder where a file is needed, or the other way round                       |
| `InvalidModificationError` | There is something already where it should go                                       |
| `VersionError`             | The file was last written at another time than `unlessChangedSince`                 |
| `TypeError`                | The path or an option is wrong, such as a path that is not whole or has `..` in it  |
| `NotSupportedError`        | It was called in a browser or a worker, or the app was made without `files`         |
| `InvalidStateError`        | Anything else, such as a full disk. `message` has what the system says              |
