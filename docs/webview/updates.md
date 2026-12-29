# Updates

An app can look for its newer versions, get them, and go on as the newer one. What the page does is the same as in [`@okeru/pwa`](../pwa/updates.md), with `startUpdates()` in the place of `startPwa()`.

You need a place on the web for the files, such as the releases of GitHub, and a key. The key is free. An app only takes a version that was signed with it, so nobody else can send your users a program, not even someone who gets into your server.

## Prepare it once

Make the key:

```sh
bunx @okeru/webview update-key --id io.example.app
```

It says what to write into `okeru.config.ts`. `from` is the folder on the web that the files will be in:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    update: {
      from: 'https://github.com/example/my-app/releases/latest/download',
      publicKey: 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a',
    },
  },
});
```

> [!WARNING]
> The secret half of the key is in `.okeru/io.example.app.pem` in your home folder. Keep a copy in a safe place, and give it to nobody. Without it, the apps that people have can never be updated again. Whoever has it, and can also put files into `from`, can put any program on their computers.

## Say that a new version is here

`ready` becomes `true` when a newer version has been downloaded and checked. `update()` closes the app and opens it again as the newer one:

```ts
import { startUpdates } from '@okeru/webview/page';

const updates = startUpdates();
const button = document.querySelector<HTMLButtonElement>('#update')!;

updates.subscribe(({ ready, version }) => {
  button.hidden = !ready;
  button.textContent = `Update to ${version}`;
});
button.addEventListener('click', () => {
  updates.update();
});
```

If nobody presses the button, the newer version is put in when the app is closed, and is there the next time it is opened. Where the system would ask for a password first, only the button and the options below do it.

> [!WARNING]
> `update()` closes all windows of the app, and what was typed and not saved is lost. A page that asks with `beforeunload` asks here too, and the app stays as it is if the person says so.

`startUpdates()` has to be called, or the app does not look for anything. In a browser it does nothing, so one build is enough for both:

```ts
import { startPwa } from '@okeru/pwa';
import { isInWindow, startUpdates } from '@okeru/webview/page';

const options = { every: 30 };
const app = isInWindow() ? startUpdates(options) : startPwa(options);
```

## Choose when

The options are those of `startPwa()`, and mean the same:

| Option   | Left out | What it does                                                                                                                                   |
| -------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `every`  | `60`     | the minutes between looks while the app is open. It also looks when it opens, and when someone comes back to it. `0`: only then                |
| `within` | no limit | the minutes after which the app updates by itself, counted from when the new version was ready. `until` is that moment                         |
| `reload` |          | a function that is asked every 5 seconds once a new version is ready. The app updates when it gives `true`, such as on a screen nobody touches |

```ts
import { startUpdates } from '@okeru/webview/page';

const updates = startUpdates({ every: 10, within: 50 });
const notice = document.querySelector('#notice')!;

updates.subscribe(({ until }) => {
  notice.textContent =
    until === undefined ? '' : `Updates by itself at ${until.toLocaleTimeString()}`;
});
```

> [!WARNING]
> With `within` and `reload`, the app closes even while someone is typing. [Save what they typed](../pwa/updates.md#set-a-limit) in `pagehide`.

If a version could not be put in, `within` and `reload` leave it alone for a day, so that the app does not close again and again. The button still tries.

## Publish a version

1. Raise the version in `package.json`. It has to be one such as `1.2.3`. An app never goes back to an older one
2. Make the app and [the installer](installer.md) as before. Beside the installer there is now a small file such as `update-windows.json`, which says what the newest version is, and is signed. On macOS there is a `.zip` too, which is what the apps get
3. Put all files in `release` into `from`, the `.json` last

To put them into the releases of GitHub, begin with the [workflow for three systems](three-systems.md). Copy what is in the file of the key into the secret `OKERU_UPDATE_KEY` of your repository, and give it to the step that makes the installer:

```yaml
- run: bunx @okeru/webview installer native
  env:
    OKERU_UPDATE_KEY: ${{ secrets.OKERU_UPDATE_KEY }}
```

Then add a job that makes the release when all three are done:

```yaml
release:
  needs: app
  runs-on: ubuntu-latest
  permissions:
    contents: write
  steps:
    - uses: actions/checkout@v7
    - uses: actions/download-artifact@v8
      with:
        path: release
        merge-multiple: true
    - run: gh release create "v$(jq -r .version package.json)" release/*
      env:
        GH_TOKEN: ${{ github.token }}
```

The repository has to be public: the app downloads without signing in.

Try it before you hand the app out: install one version, publish the next, and press the button. An app that you handed out without `update` does not learn it by itself. Its users install the first version with it by hand.

## On each system

| System  | How it is put in                                                                                                                                    |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS   | the app is replaced where it is. It has to be in a folder that the person can write to, such as the applications of an administrator, and be theirs |
| Windows | the installer runs without its windows. If the app was installed for everyone, Windows asks for an administrator                                    |
| Linux   | the `.deb` is installed with `apt-get`. The system asks for a password each time, through `pkexec`                                                  |

These do not update themselves, and take the new installer by hand:

- On macOS, an app that is opened from the `.dmg`, or was installed for everyone with a `.pkg`
- On Linux, an app that was not installed from the `.deb`

If your certificate for macOS or Windows is [prepared](signing.md), go on signing with it. The key here is another thing: it tells the app who made the new version, and the certificate tells the system.

## When it does not work

What went wrong is in the console of the page, as a warning. Without a network, the app looks again later.

| What you see                                     | Do this                                                                                                                                         |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Nothing is found                                 | open `from` with `/update-windows.json` (or the file of your system) at its end in a browser. It has to be downloaded there, without signing in |
| The installer is not made, as the key is missing | put it back to its place, or into `OKERU_UPDATE_KEY`                                                                                            |
| You want another key                             | publish one more version that is signed with the old key and has the new `publicKey`. Those after it are signed with the new one                |
| You changed `--mac`                              | the name of the `.json` changes with it, and the apps that people have go on looking for the old one. Stay with one kind                        |

There is no option that leaves out the check, and `from` has to be `https://`.
