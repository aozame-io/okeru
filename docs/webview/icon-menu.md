# The menu of the icon

A click on the icon of the app with the other button of the mouse, in the taskbar of Windows or in the Dock of macOS, shows a menu of the system. Write `shortcuts` into the manifest to have entries of your own in it:

```json
{
  "name": "Notes",
  "shortcuts": [
    { "name": "New note", "url": "/new" },
    { "name": "Today", "url": "/list?day=today" }
  ]
}
```

This is [the same `shortcuts`](https://developer.mozilla.org/docs/Web/Progressive_web_apps/Manifest/Reference/shortcuts) that an installed web app has, so one manifest serves both. There is nothing to import, and nothing to allow.

An entry opens a new window at its `url`. There `location` says which one it was, so a router needs nothing more. When there is no file at that address, the window shows `index.html`.

## Where it is shown

| System  | Where                                                                  | When the app is not open |
| ------- | ---------------------------------------------------------------------- | ------------------------ |
| Windows | on its icon in the taskbar and in the Start menu                       | shown, once it was open  |
| macOS   | on its icon in the Dock                                                | not shown                |
| Linux   | on its icon, once the app is [installed](installer.md) with the `.deb` | shown                    |

- The systems show the names only. Of `shortcuts`, `name` and `url` are used, and the icons are not
- Windows shows as many as it has room for, so put the important ones first
- On Linux it is up to the desktop whether there is such a menu
- The installer of okeru removes the entries again when the app is removed
- On Windows, the window of [`okeru-webview dev`](developing.md) leaves them out

## What is checked

The `url` has to be on your own site, as in `/new` or `./new`. One that is elsewhere, or has no name, is left out, and the command says so. When another program opens your app with an address that is not in `shortcuts`, the app opens as always.
