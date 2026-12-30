# Publish in the Microsoft Store

An app from the Microsoft Store opens on Windows without a warning, and you buy no certificate: the Store signs it. Registering is free too, for individuals and for companies. In return, [Microsoft looks at the app](https://learn.microsoft.com/windows/apps/publish/store-policies) before it is there, which usually takes a few business days.

This is only for Windows. For what you hand out yourself, there is [the installer](installer.md), and [signing](signing.md).

## Tell okeru what the Store calls your app

1. [Register as a developer](https://storedeveloper.microsoft.com). An account for an individual cannot become one for a company later
2. Reserve the name of the app in [Partner Center](https://partner.microsoft.com/dashboard). It has to be the `name` in your manifest
3. Copy the three values under **Product identity**:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    id: 'io.example.app',
    installer: {
      store: {
        name: '12345Example.Notes',
        publisher: 'CN=01234567-89AB-CDEF-0123-456789ABCDEF',
        publisherName: 'Example',
      },
    },
  },
});
```

| Option          | In Partner Center                                                                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`          | `Package/Identity/Name`                                                                                                                                                                                             |
| `publisher`     | `Package/Identity/Publisher`                                                                                                                                                                                        |
| `publisherName` | `Package/Properties/PublisherDisplayName`                                                                                                                                                                           |
| `languages`     | not there. The languages of the app, such as `['ja', 'en-us']`, the main one first. Left out, they are those of [the name of the app](languages.md#the-name-of-the-app), or else `lang` of the manifest, or `en-us` |

None of it is secret.

## Make the package

On Windows, with the [Windows SDK](https://developer.microsoft.com/windows/downloads/windows-sdk) installed:

```sh
bunx @okeru/webview
bunx @okeru/webview installer --store
```

It is written into `release`, as an `.msix`. Without `--store`, the command makes the installer as before, so you can have both.

- The version has to be one such as `1.2.3`, from `1.0.0` on. The Store takes no `0.9.0` and no `1.2.3-beta.1`
- The app needs an icon of 256x256 or more
- Windows cannot open the `.msix` by itself, for nobody has signed it yet

On GitHub Actions, the SDK is there. In the [workflow for three systems](three-systems.md), add this step after the one that makes the installer:

```yaml
- if: runner.os == 'Windows'
  run: bunx @okeru/webview installer --store
```

## Try it first

Some things are different in an app from the Store. This puts yours on your computer as if it came from there:

```sh
bunx @okeru/webview installer --store --try
```

Turn on Developer Mode in the settings of Windows before, under **For developers**. The app is then in the start menu. Run the command again after a change: what the app stored stays. To take it away, uninstall it in the start menu.

## Send it in

In Partner Center, begin a submission and upload the `.msix`. Besides pictures, a description and the age rating, it wants to know:

- **Why the app uses `runFullTrust`**, under **Submission options**. Every app made like this has it. You can write: "This is a desktop app (Win32) that shows its own web pages in WebView2. It needs full trust to run as one."
- **The address of a privacy policy.** The Store wants one from all desktop apps, also from one that collects nothing

For a new version, raise the version, make the package and upload it to a new submission. The Store brings it to those who have the app.

## What is different in the app

You need no other code. okeru does these in the way of the Store:

| What                              | From the Store                                                                                                                                                          |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Updates](updates.md)             | the Store brings them. `update` is left out, and `startPwa()` finds nothing                                                                                             |
| [Open at login](login.md)         | the same. If the person has turned it off in the settings of Windows, only they can turn it on again: `setOpensAtLogin()` fails with a `NotAllowedError`                |
| [The command](command.md)         | it is there from the beginning. `setCommand(false)` fails with a `NotAllowedError`: the person turns it off in the settings of Windows, under **App execution aliases** |
| [The menu of a file](files.md)    | `fileMenu` is left out. The app is offered for the kinds of files in `file_handlers` as before, but not for endings with two dots, such as `.tar.gz`                    |
| [Links](links.md)                 | the same. What they begin with has 39 letters at most                                                                                                                   |
| [Notifications](notifications.md) | the same                                                                                                                                                                |
| What the app stores               | in a place of its own. Windows removes it with the app                                                                                                                  |

- Whoever has the app from your installer and gets it from the Store as well has two apps. The one does not see what the other stored
- What the app, its [helper](helper.md) or [a command](commands.md) writes into `AppData`, Windows keeps for this app alone. Other programs do not find it there. This also hits tools that install something into `AppData`. All other folders are as before
- Windows 11 has the WebView2 Runtime, and nearly every Windows 10 too. The Store does not install it where it is missing

## What has been tried

On Windows Server 2025: making a package, installing it with a certificate of our own, turning opening at login on and off, the command, a link, a notification, being offered for a kind of file, the menu of the icon, a helper, where things are stored, `--try`, and removing it. **Not tried yet:** a real login, what happens once the person has turned it off in the settings of Windows, sending an app to the Store, and what Microsoft says to it.
