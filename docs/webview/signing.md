# Sign the app

okeru does not sign anything. macOS and Windows warn about an app that was downloaded and is not signed, or do not open it. On your own computer you do not notice this, so try the app on another one.

## The order

Making the app and making the installer are two steps, so that you can sign in between:

```sh
bunx @okeru/webview dist --id io.example.app        # 1. make the app
# 2. sign what is in native
bunx @okeru/webview installer native                # 3. make the installer
# 4. sign what is in release. On macOS, notarize it
```

| System  | What it takes                                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| macOS   | a certificate "Developer ID Application" of Apple. Sign the `.app` with `codesign`, then have the `.dmg` notarized with `notarytool` |
| Windows | a certificate for signing code. Sign the `.exe` with `signtool`, make the installer, and sign that too                               |
| Linux   | nothing. A `.deb` that is downloaded installs without a signature                                                                    |

On macOS, the hardened runtime that notarizing asks for shuts off the camera and the microphone. An app that uses them needs the entitlements `com.apple.security.device.camera` and `com.apple.security.device.audio-input`.

With [a helper](helper.md), sign that first, and the app after it. On macOS, it is `Contents/MacOS/<name>-helper`, and needs the hardened runtime too. One that Bun made needs [entitlements of its own](https://bun.com/docs/bundler/executables) there. On Windows, it is `<name>-helper.exe`.

An app that is signed with a real certificate has not been tried by us yet.

## Leave `NOTICES.txt` where it is

It has the licenses of the parts that the window is made of. They have to go with the app.
