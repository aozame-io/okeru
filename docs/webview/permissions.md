# What the app has to ask for

These work only when you say that the app uses them. A page that somebody else got into your app gets nothing more either.

```sh
bunx @okeru/webview dist --id io.example.app --allow notifications --allow "camera=To show you to the others"
```

| `--allow`       | The page uses                                                 | macOS                                | Windows            | Linux              |
| --------------- | ------------------------------------------------------------- | ------------------------------------ | ------------------ | ------------------ |
| `notifications` | `Notification`                                                | yes                                  | yes                | yes                |
| `clipboard`     | `navigator.clipboard.readText()`, without a prompt            | yes                                  | yes                | yes                |
| `files`         | `@okeru/webview/files` ([Files and folders by path](disk.md)) | the person is asked for some folders | yes                | yes                |
| `camera`        | `getUserMedia({ video: true })`                               | the person is asked                  | yes                | yes                |
| `microphone`    | `getUserMedia({ audio: true })`                               | the person is asked                  | yes                | yes                |
| `screen`        | `getDisplayMedia()`                                           | the person chooses                   | the person chooses | the person chooses |
| `location`      | `navigator.geolocation`                                       | no                                   | yes                | with GeoClue       |
| `tray`          | `setTray()` ([The tray](tray.md))                             | yes                                  | yes                | with AppIndicator  |
| `shortcuts`     | `setShortcuts()`                                              | yes                                  | yes                | on X11             |
| `login`         | `setOpensAtLogin()`                                           | yes                                  | yes                | yes                |

The text after `=` is what macOS shows when it asks for the camera, the microphone or a folder. In [okeru.config.ts](api/config.md) and from code, it is
`allow: { camera: 'To show you to the others', notifications: '' }`.

When you [sign the app](signing.md) with `--sign`, it gets the entitlements for the camera and the microphone that macOS wants besides.
