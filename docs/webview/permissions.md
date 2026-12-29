# What the app has to ask for

These work only when you say that the app uses them. A page that somebody else got into your app gets nothing more either.

```sh
bunx @okeru/webview dist --id io.example.app --allow notifications --allow "camera=To show you to the others"
```

| `--allow`       | The page uses                                                                                                             | macOS               | Windows            | Linux                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------- | ------------------ | ---------------------------- |
| `notifications` | `Notification`                                                                                                            | yes                 | yes                | yes                          |
| `clipboard`     | `navigator.clipboard.readText()`, without a prompt                                                                        | yes                 | yes                | yes                          |
| `camera`        | `getUserMedia({ video: true })`                                                                                           | the person is asked | yes                | yes                          |
| `microphone`    | `getUserMedia({ audio: true })`                                                                                           | the person is asked | yes                | yes                          |
| `screen`        | `getDisplayMedia()`                                                                                                       | the person chooses  | the person chooses | the person chooses           |
| `location`      | `navigator.geolocation`                                                                                                   | no                  | yes                | with GeoClue                 |
| `tray`          | `setTray()` ([The tray](tray.md))                                                                                         | yes                 | yes                | with AppIndicator            |
| `shortcuts`     | `setShortcuts()`, `checkShortcut()`                                                                                       | yes                 | yes                | on X11                       |
| `top`           | `setAlwaysOnTop()` ([The window and its icon](window-and-icon.md))                                                        | yes                 | yes                | on X11                       |
| `badge`         | `navigator.setAppBadge()`, `setProgress()` ([The window and its icon](window-and-icon.md#a-number-and-a-bar-on-the-icon)) | yes                 | yes                | on Ubuntu, Plasma and others |
| `login`         | `setOpensAtLogin()`                                                                                                       | yes                 | yes                | yes                          |
| `identity`      | `verifyPerson()` ([Ask who it is](verify.md))                                                                             | yes                 | with Windows Hello | no                           |

The text after `=` is what macOS shows when it asks for the camera or the microphone. In [okeru.config.ts](api/config.md) and from code, it is
`allow: { camera: 'To show you to the others', notifications: '' }`.

When you [sign the app](signing.md) with `--sign`, it gets the entitlements for the camera and the microphone that macOS wants besides.
