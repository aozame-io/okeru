# What the app has to ask for

These work only when you say that the app uses them. A page that somebody else got into your app gets nothing more either.

```sh
bunx @okeru/webview dist --id io.example.app --allow notifications --allow "camera=To show you to the others"
```

| `--allow`       | The page uses                                                                                                                          | macOS                                | Windows            | Linux                          |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------ | ------------------------------ |
| `notifications` | `notify()` ([Notifications](notifications.md)), `Notification`                                                                         | yes                                  | yes                | yes                            |
| `clipboard`     | `navigator.clipboard.readText()`, without a prompt                                                                                     | yes                                  | yes                | yes                            |
| `files`         | `@okeru/webview/files` ([Files and folders by path](disk.md))                                                                          | the person is asked for some folders | yes                | yes                            |
| `camera`        | `getUserMedia({ video: true })`                                                                                                        | the person is asked                  | yes                | yes                            |
| `microphone`    | `getUserMedia({ audio: true })`                                                                                                        | the person is asked                  | yes                | yes                            |
| `screen`        | `getDisplayMedia()`                                                                                                                    | the person chooses                   | the person chooses | the person chooses             |
| `location`      | `navigator.geolocation`                                                                                                                | no                                   | yes                | with GeoClue                   |
| `network`       | `networkDevices()` ([Devices](devices.md))                                                                                             | the person is asked                  | yes                | with Avahi                     |
| `tray`          | `setTray()` ([The tray](tray.md))                                                                                                      | yes                                  | yes                | with AppIndicator              |
| `usb`           | `usbDevices()` ([Devices](devices.md#devices-on-usb))                                                                                  | yes                                  | yes                | yes                            |
| `bluetooth`     | `bluetoothDevices()` ([Devices](devices.md#devices-on-bluetooth))                                                                      | the person is asked                  | yes                | with BlueZ                     |
| `shortcuts`     | `setShortcuts()`, `checkShortcut()`                                                                                                    | yes                                  | yes                | on X11                         |
| `top`           | `setAlwaysOnTop()` ([The window and its icon](window-and-icon.md))                                                                     | yes                                  | yes                | on X11                         |
| `badge`         | `navigator.setAppBadge()`, `setProgress()` ([The window and its icon](window-and-icon.md#a-number-and-a-bar-on-the-icon))              | yes                                  | yes                | on Ubuntu, Plasma and others   |
| `transparent`   | a transparent background in CSS ([The window and its icon](window-and-icon.md#a-window-to-see-through))                                | yes                                  | yes                | with a compositor              |
| `login`         | `setOpensAtLogin()`                                                                                                                    | yes                                  | yes                | yes                            |
| `threads`       | `SharedArrayBuffer`, for [WebAssembly in several threads](wasm.md)                                                                     | yes                                  | yes                | yes                            |
| `device`        | `deviceInfo()` ([The computer](computer.md))                                                                                           | yes                                  | yes                | yes                            |
| `load`          | `systemLoad()`, `onSystemLoad()`                                                                                                       | yes                                  | yes                | yes                            |
| `apps`          | `openApps()`                                                                                                                           | yes                                  | yes                | on X11, and in part on Wayland |
| `awake`         | `preventSleep()` ([Keep the computer awake](awake.md))                                                                                 | yes                                  | yes                | on GNOME, KDE and the like     |
| `paste`         | `pasteIntoOtherApp()` ([Paste into other apps](paste.md))                                                                              | the person has to allow it           | yes                | on X11                         |
| `power`         | `powerInfo()`, `onPowerChanged()`, `onSleepChanged()` ([Battery, sleep and being away](power.md))                                      | yes                                  | yes                | sleep with systemd             |
| `idle`          | `idleTime()` ([Being away](power.md#being-away))                                                                                       | yes                                  | yes                | on GNOME and X11               |
| `secrets`       | `getSecret()`, `setSecret()` ([Passwords and tokens](secrets.md))                                                                      | yes                                  | yes                | with a keyring                 |
| `identity`      | `verifyPerson()` ([Ask who it is](verify.md))                                                                                          | yes                                  | with Windows Hello | no                             |
| `any-command`   | `runCommand()`, `openTerminal()` and others ([Commands and terminals](commands.md)). **The page can then do anything on the computer** | yes                                  | yes                | yes                            |

How to record and save with them is in [Record pictures and sound](recording.md).

The text after `=` is what macOS shows when it asks for the camera, the microphone, the local network, Bluetooth or a folder. In [okeru.config.ts](api/config.md) and from code, it is
`allow: { camera: 'To show you to the others', notifications: true }`. Write `true` for what the person is not asked about. For the rest, say why: with `true`, macOS shows only the name of the app and a word such as `camera`, and the build on a Mac tells you so. The text can be [in many languages](languages.md).

When you [sign the app](signing.md) with `--sign`, it gets the entitlements for the camera and the microphone that macOS wants besides.

Which servers the page can reach is said in another place: [Say where the app may connect to](connect.md).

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
