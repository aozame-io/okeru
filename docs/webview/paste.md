# Paste into other apps

For an app that keeps phrases or what was copied: the person chooses something, and it is pasted into the app that they were using before.

```ts
import { pasteIntoOtherApp } from '@okeru/webview/page';

const isPasted = await pasteIntoOtherApp('Thank you for your message.');
if (!isPasted) alert('It is copied. Paste it with Ctrl+V, or ⌘V on a Mac.');
```

The app has to say that it does this:

```sh
bunx @okeru/webview --id io.example.app --allow paste
```

- It goes back to the app that was in front last, and pastes where the cursor is. If your app was not in front, as with a [key that works everywhere](shortcuts.md), it pastes where the person is
- The text stays in the clipboard, in place of what was there. So the person can still paste it when it gives `false`
- `true` says that the keys for pasting were sent. No system tells whether the other app did something with them
- Your page cannot press other keys, and does not learn which app it was
- When the person goes to yet another app on the way, nothing is pasted there, and it gives `false`
- One text after the other: while one is on its way, a second one gives `false` at once and is not copied. Nothing is pasted either when the text could not be put into the clipboard, so what was there before never ends up in another app
- Control characters are taken out of the text, except line breaks and tabs, for a terminal takes some of them as orders. This is not done to what you put into the clipboard yourself. A line break in a terminal still runs the line, so look at a text that somebody else wrote before you paste it

## Phrases that come up with a key

```ts
import { hideWindow, pasteIntoOtherApp, setShortcuts, showWindow } from '@okeru/webview/page';

await setShortcuts({ 'CmdOrCtrl+Shift+Space': showWindow });

async function choose(phrase: string) {
  await hideWindow();
  await pasteIntoOtherApp(phrase);
}
```

This needs `--allow paste`, `--allow shortcuts` and, for `hideWindow()`, `--allow tray`. Without `hideWindow()`, the window stays behind the other app.

## Pictures, and text with a form

Put them into the clipboard as on any page, right after a click or a key, and paste without a text. For text with a form, give both `text/html` and `text/plain`.

```ts
import { pasteIntoOtherApp } from '@okeru/webview/page';

async function pastePicture(picture: Blob) {
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })]);
  await pasteIntoOtherApp();
}
```

## Let the person allow it on a Mac

macOS lets an app do this only after the person has allowed it in System Settings. Say first why your app needs it, and then ask:

```ts
import { askToPaste, mayPaste } from '@okeru/webview/page';

async function setUp(question: HTMLElement, button: HTMLButtonElement) {
  const look = async () => {
    question.hidden = await mayPaste();
  };
  button.onclick = () => askToPaste();
  addEventListener('focus', look); // The person comes back from the settings
  await look();
}
```

`askToPaste()` does what the Mac at hand needs, so you do not have to look at its version. It gives at once whether it is allowed already:

| macOS           | What the person sees                                 | What they do                                                                                                                                                                                    |
| --------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 27.3 and newer  | **System & App Protection Override** in the settings | Click **+**, choose your app, and then **Override System Protections**, or **Choose Apps** for some apps only. macOS warns that the app could control all of the Mac, and asks for the password |
| older than that | a question of macOS with a button to the settings    | Turn on your app under **Accessibility**                                                                                                                                                        |

With **Choose Apps**, `mayPaste()` gives `true`, and `pasteIntoOtherApp()` gives `false` for the apps that were not chosen. It also gives `false` while macOS asks the person whether your app may use one of them.

On Windows and on Linux with X11, nobody has to be asked, and both functions give `true`. On Wayland and in a browser they give `false`.

## The steps beside the settings

While the person is in System Settings, a frame stands around its window, with the name and the icon of your app and the steps beside it. The steps fit the version of macOS, in English, Japanese or Chinese, and in [more languages](languages.md#what-the-window-says) if you write them. It goes with the window, takes no clicks, covers nothing of the settings, and goes away once the person has allowed your app.

```ts
import { askToPaste } from '@okeru/webview/page';

await askToPaste({ color: '#0b57d0', text: 'Memo pastes the phrase that you choose.' });
```

- `color`: of the frame and the text beside it, as `#rrggbb`. Red without one
- `text`: what your app needs it for, before the steps, with up to 300 letters
- `askToPaste(false)` shows neither the frame nor the steps

The frame is around the whole window, and not around the switch: where that is, macOS tells only apps that have this permission already. When there is no room beside the window, only the frame is shown. On macOS 12 and older, and on versions that came after this version of okeru, nothing is shown, as the steps may be others there.

## Where it does not work

- **Windows**: an app that runs as administrator, unless yours does too. It gives `false`
- **Linux**: Wayland has no way for it, and it gives `false`. On X11, a terminal wants other keys for pasting (Ctrl+Shift+V), so nothing comes there although it gives `true`
- **The Mac App Store**: Apple has [refused apps](https://developer.apple.com/forums/thread/820594) that paste this way
- **In a browser**, the text is only copied, and it gives `false`

## Into your own app

This needs no permission: write the text where the cursor is, or in place of what is selected.

```ts
function insert(field: HTMLTextAreaElement, phrase: string) {
  field.setRangeText(phrase, field.selectionStart, field.selectionEnd, 'end');
}
```
