# What the app has to ask for

These work only when you say that the app uses them. A page that somebody else got into your app gets nothing more either.

```sh
bunx @okeru/webview dist --id io.example.app --allow notifications --allow "camera=To show you to the others"
```

| `--allow`       | The page uses                                             | macOS                      | Windows            | Linux              |
| --------------- | --------------------------------------------------------- | -------------------------- | ------------------ | ------------------ |
| `notifications` | `Notification`                                            | yes                        | yes                | yes                |
| `clipboard`     | `navigator.clipboard.readText()`, without a prompt        | yes                        | yes                | yes                |
| `camera`        | `getUserMedia({ video: true })`                           | the person is asked        | yes                | yes                |
| `microphone`    | `getUserMedia({ audio: true })`                           | the person is asked        | yes                | yes                |
| `screen`        | `getDisplayMedia()`                                       | the person chooses         | the person chooses | the person chooses |
| `location`      | `navigator.geolocation`                                   | no                         | yes                | with GeoClue       |
| `tray`          | `setTray()` ([The tray](tray.md))                         | yes                        | yes                | with AppIndicator  |
| `shortcuts`     | `setShortcuts()`                                          | yes                        | yes                | on X11             |
| `paste`         | `pasteIntoOtherApp()` ([Paste into other apps](paste.md)) | the person has to allow it | yes                | on X11             |
| `login`         | `setOpensAtLogin()`                                       | yes                        | yes                | yes                |

The text after `=` is what macOS shows when it asks for the camera or the microphone. In [okeru.config.ts](api/config.md) and from code, it is
`allow: { camera: 'To show you to the others', notifications: '' }`.

When you [sign the app](signing.md) with `--sign`, it gets the entitlements for the camera and the microphone that macOS wants besides.

## Open the settings of the system

Somebody who has said no is not asked again by most systems. Give them a button that opens the right page of the settings:

```ts
import { openSettings } from '@okeru/webview/page';

const button = document.querySelector('button');
button?.addEventListener('click', () => openSettings('camera'));
```

It takes the names from the table above, and only those that the app has said that it uses. For any other it fails with a `NotAllowedError`. It gives `false` where there is no such page:

| Name                                             | macOS | Windows | Linux |
| ------------------------------------------------ | ----- | ------- | ----- |
| `camera`, `microphone`, `notifications`, `login` | yes   | yes     | no    |
| `location`                                       | no    | yes     | no    |
| `screen`, `paste`                                | yes   | no      | no    |

Only the person can turn something on there. Look again when they come back, with the `focus` event of the page. To ask for pasting the first time, use [`askToPaste()`](paste.md#let-the-person-allow-it-on-a-mac). After the screen was allowed, macOS may want the app to be opened again.
