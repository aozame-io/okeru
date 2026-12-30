# Sign the app

macOS and Windows warn about an app that was downloaded and is not signed, or do not open it. On your own computer you do not notice this, so try the app on another one.

Once [macOS](#macos) and [Windows](#windows) are prepared, one option makes an installer that is signed:

```sh
bunx @okeru/webview dist --id io.example.app
bunx @okeru/webview installer native --sign
```

On macOS an app has to be notarized besides: Apple looks at it by machine, and writes down that nothing is wrong with it.

| System  | What `--sign` does                                                                                                                                                                                                                         |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| macOS   | signs the app for the hardened runtime, makes the `.dmg` (or the `.pkg`) and signs it, has Apple check it (notarize), and puts the answer of Apple into it. An app that [asks for](permissions.md) the camera or the microphone keeps them |
| Windows | signs the app, the installer, and the program that removes the app                                                                                                                                                                         |
| Linux   | nothing. A `.deb` that is downloaded installs without a signature                                                                                                                                                                          |

With [a helper](helper.md) in the app, `--sign` signs that as well, and first. On macOS it gets the hardened runtime too, and keeps the entitlements that it already has. One that Bun made needs some: [put them in when you build it](helper.md#sign-it-too).

Without `--sign` nothing is signed. With `sign: true` in [`installer` of okeru.config.ts](api/config.md) it is signed each time, and so it is with a `sign: { … }` that says [which certificate](#where-there-are-several-certificates). `--no-sign` leaves it out once. When there is no certificate, it stops with an error, and does not go on without signing.

## macOS

It takes a membership of the [Apple Developer Program](https://developer.apple.com/programs/), which costs money each year, and Xcode on the Mac. Only you can become a member. The rest is prepared with this command:

```sh
bunx @okeru/webview signing
```

It looks at what is there, says the next step, opens the page of Apple for it, and shows the file that Apple wants in Finder. Hand what you download from Apple to the command, the certificate (`.cer`) and the key for notarizing (`.p8`). When there is a ✓ at every line, you are done:

```sh
bunx @okeru/webview signing ~/Downloads/developerID_application.cer
bunx @okeru/webview signing ~/Downloads/AuthKey_ABCDE12345.p8 --issuer 12345678-90ab-cdef-1234-567890abcdef
```

1. The **certificate** says who made the app. The command makes the key and the request for it, and puts what Apple gives into the keychain. Only the Account Holder of the membership can make it. For an installer with `--choices`, make a second one, "Developer ID Installer", with the same request, and hand it over too
2. The **key for notarizing** lets `--sign` ask Apple. Make it in App Store Connect under **Team Keys**, with the access **Developer**. Its Issuer ID stands above the list. Apple gives the file only once, so keep it in a safe place. The command puts the key into the keychain as well

The first time you sign, macOS asks whether `codesign` may use the key. Choose **Always Allow**.

A certificate that Xcode made works too, when it is in the keychain. The certificates of Apple last a year now. The command says when yours ends, and what to do in the last 30 days. What you signed before goes on opening.

## Windows

If you publish the app only [in the Microsoft Store](store.md), you need none of this: the Store signs it, for free.

Signing takes [SignTool of the Windows SDK](https://developer.microsoft.com/windows/downloads/windows-sdk) and a certificate that Windows trusts. `bunx @okeru/webview signing` says whether both are there.

You buy the certificate, and whoever sells it checks who you are. Microsoft [compares the ways](https://learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options), with what they cost and in which countries they are sold. The key comes on a device, or stays with a service:

To sign on GitHub Actions, take a service. To sign only on your own computer, either will do.

- **On a device**: plug it in and install its driver. `--sign` finds the certificate in the store of Windows
- **With a service**: say the command that signs a file, with `{file}` where the file goes. For Azure Artifact Signing, get the files that [Microsoft names](https://learn.microsoft.com/en-us/azure/artifact-signing/how-to-signing-integrations), and write:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

const timestamp = ['/tr', 'http://timestamp.acs.microsoft.com', '/td', 'SHA256'];
const service = ['/dlib', 'C:/signing/Azure.CodeSigning.Dlib.dll', '/dmdf', 'metadata.json'];

export default defineConfig({
  webview: {
    installer: {
      sign: {
        windows: {
          command: ['signtool', 'sign', '/fd', 'SHA256', ...timestamp, ...service, '{file}'],
        },
      },
    },
  },
});
```

Windows may still warn about a signed app that few people have opened. This ends as more people do, whatever the certificate cost.

## On GitHub Actions

On a server, `--sign` takes what is secret from the environment. For macOS, this puts all five into the secrets of your repository. Run it on the Mac that you prepared, after you installed [`gh`](https://cli.github.com) and signed in with `gh auth login`:

```sh
bunx @okeru/webview signing --github example/my-app
```

In the [workflow for three systems](three-systems.md), the step that makes the installer then is:

```yaml
- run: bunx @okeru/webview installer native --sign
  env:
    OKERU_APPLE_CERTIFICATE: ${{ secrets.OKERU_APPLE_CERTIFICATE }}
    OKERU_APPLE_CERTIFICATE_PASSWORD: ${{ secrets.OKERU_APPLE_CERTIFICATE_PASSWORD }}
    OKERU_APPLE_KEY: ${{ secrets.OKERU_APPLE_KEY }}
    OKERU_APPLE_KEY_ID: ${{ secrets.OKERU_APPLE_KEY_ID }}
    OKERU_APPLE_ISSUER_ID: ${{ secrets.OKERU_APPLE_ISSUER_ID }}
    OKERU_WINDOWS_CERTIFICATE: ${{ secrets.OKERU_WINDOWS_CERTIFICATE }}
    OKERU_WINDOWS_CERTIFICATE_PASSWORD: ${{ secrets.OKERU_WINDOWS_CERTIFICATE_PASSWORD }}
```

| Secret                                                            | What it is                                                                                                                  |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `OKERU_APPLE_CERTIFICATE`, `OKERU_APPLE_CERTIFICATE_PASSWORD`     | a `.p12` with the certificate and its key, as base64, and its password                                                      |
| `OKERU_APPLE_KEY`, `OKERU_APPLE_KEY_ID`, `OKERU_APPLE_ISSUER_ID`  | all that is in `AuthKey_….p8`, the ID in its name, and the Issuer ID                                                        |
| `OKERU_WINDOWS_CERTIFICATE`, `OKERU_WINDOWS_CERTIFICATE_PASSWORD` | a `.pfx` as base64, and its password. Only if you have such a file: new certificates that Windows trusts do not come as one |

If you sign for Windows with a service, set `windows.command`, and add what the service wants to know to the `env` of this step. If only one system is prepared, add `--sign` only there.

If Xcode made your certificate, export it in Keychain Access as a `.p12`, and set the secrets yourself.

A certificate from the environment is in the keychain, or in the store of Windows, only while the command runs. No secret is in a message or in the list of running programs, and there is no option for one: do not write any into okeru.config.ts.

## Where there are several certificates

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    installer: {
      sign: {
        mac: { team: 'ABCDE12345' },
        windows: { certificate: 'Example Inc.' },
      },
    },
  },
});
```

| Option                | Left out                        | What it is                                                                                    |
| --------------------- | ------------------------------- | --------------------------------------------------------------------------------------------- |
| `mac.team`            | the only one there is           | the team that the certificate belongs to                                                      |
| `mac.profile`         | `okeru`                         | what the key for notarizing is called in the keychain, if you stored one with `notarytool`    |
| `mac.notarize`        | `true`                          | `false` signs without asking Apple. Other Macs do not open such an app when it was downloaded |
| `windows.certificate` | the only one there is           | a part of the name of the certificate, or its thumbprint                                      |
| `windows.timestamp`   | `http://timestamp.digicert.com` | the server that says when it was signed, so that the signature outlives the certificate       |
| `windows.command`     |                                 | another command that signs `{file}`. The other options for Windows then do nothing            |

## What has been tried

On macOS and Windows, with certificates that we made ourselves: signing, the time, the entitlement for the camera, opening the signed app, and that nothing of the certificate stays on the computer. **Not tried yet:** a certificate of Apple, a real answer from notarizing, and a certificate that Windows trusts.

## Leave `NOTICES.txt` where it is

It has the licenses of the parts that the window is made of. They have to go with the app.
